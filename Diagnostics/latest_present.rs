//! Crash-only process-wide breadcrumbs. These are observations across threads,
//! not the call stack of the thread that raised an exception.
use std::fmt::Write;
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};

pub(super) struct History { entered: AtomicU64, returned: AtomicU64 }
const ID_MASK:u32 = 0x003f_ffff;
fn next(prev:u64)->u32 { let n=(((prev as u32)>>10).wrapping_add(1))&ID_MASK; if n==0 {1} else {n} }
fn pack(ms:u32,id:u32,path:u8,buffer:u32)->u64 {
    (u64::from(ms)<<32) | (u64::from(id)<<10) | (u64::from(path&3)<<8) | u64::from(buffer.min(255))
}
impl History {
    pub(super) const fn new()->Self {Self{entered:AtomicU64::new(0),returned:AtomicU64::new(0)}}
    pub(super) fn enter(&self,ms:u32,path:u8,buffer:u32)->u32 {
        // Only publishers retry; the exception path never spins or locks.
        let old=self.entered.fetch_update(Relaxed,Relaxed,|v|Some(pack(ms,next(v),path,buffer))).unwrap();
        next(old)
    }
    pub(super) fn returned(&self,id:u32,hr:i32) {
        self.returned.store((u64::from(id)<<32)|u64::from(hr as u32),Relaxed);
    }
    pub(super) fn write(&self,now_ms:u32,out:&mut dyn Write) {
        let start=self.entered.load(Relaxed); if start==0 {return;}
        let finish=self.returned.load(Relaxed);
        if self.entered.load(Relaxed)!=start {
            let _=out.write_str("larp: host Present history changed during snapshot (not fault-thread context)");return;
        }
        let bits=start as u32;
        let path=match (bits>>8)&3 {0=>"direct",1=>"fsr-real",2=>"fsr-extra",_=>"other"};
        let _=write!(out,"larp: host Present history (not fault-thread context): enter={} path={} buffer={} entry_age_ms={} ",
            bits>>10,path,bits&255,now_ms.wrapping_sub((start>>32) as u32));
        if finish==0 { let _=out.write_str("last_return=none"); } else {
            // An older call may finish later than a newer one. Never infer an
            // in-flight call or causality from the two independently sampled IDs.
            let _=write!(out,"last_return={} hr={:#010x}",finish>>32,finish as u32);
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn report(h:&History,t:u32)->String{let mut b=String::new();h.write(t,&mut b);b}
    #[test] fn empty_is_not_evidence(){assert!(report(&History::new(),0).is_empty());}
    #[test] fn worker_reports_last_return_not_a_synchronous_crash(){
        let h=std::sync::Arc::new(History::new());let id=h.enter(101,0,2);h.returned(id,0);
        let t=std::thread::spawn(move||report(&h,111)).join().unwrap();
        assert!(t.contains("not fault-thread context"));assert!(t.contains("path=direct buffer=2 entry_age_ms=10 last_return=1 hr=0x00000000"));
    }
    #[test] fn entered_but_no_return_does_not_make_up_hresult(){
        let h=History::new();h.enter(3,1,1);let t=report(&h,6);assert!(t.contains("fsr-real"));assert!(t.ends_with("last_return=none"));
    }
    #[test] fn overlapping_calls_keep_their_own_ids_and_hresult(){
        let h=History::new();let a=h.enter(1,0,0);let b=h.enter(2,2,4);h.returned(b,0);h.returned(a,0x887a0005u32 as i32);
        let t=report(&h,7);assert!(t.contains("enter=2 path=fsr-extra"));assert!(t.contains("last_return=1 hr=0x887a0005"));
    }
    #[test] fn clock_wrap_and_output_fit(){let h=History::new();h.enter(u32::MAX-1,3,2000);let s=report(&h,2);assert!(s.contains("buffer=255 entry_age_ms=4"));assert!(s.len()<256);}
    #[test] fn counter_wrap_reserves_zero(){assert_eq!(next((ID_MASK as u64)<<10),1);}
    #[test] fn racing_threads_issue_distinct_tickets(){
        let h=std::sync::Arc::new(History::new());let jobs:Vec<_>=(0..8).map(|p|{let h=h.clone();std::thread::spawn(move||{
            let mut ids=Vec::new();for i in 0..800{let n=h.enter(i,p%3,0);h.returned(n,0);ids.push(n);}ids
        })}).collect();let mut all=Vec::new();for j in jobs{all.extend(j.join().unwrap())}all.sort();all.dedup();assert_eq!(all.len(),6400);
    }
}
