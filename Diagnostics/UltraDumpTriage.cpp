// Read-only UltraCore crash triage. No live attach, downloads, uploads or dump-memory output.
#include <windows.h>
#include <initguid.h>
#include <dbgeng.h>
#include <dbghelp.h>
#include <cstdio>
#include <vector>
#include <cstring>
struct Debug {
 IDebugClient *client=nullptr; IDebugControl *ctrl=nullptr;
 IDebugSymbols *sy=nullptr; IDebugSystemObjects *sys=nullptr;
 ~Debug(){if(sys)sys->Release();if(sy)sy->Release();if(ctrl)ctrl->Release();if(client)client->Release();}
};
int main(int argc,char** argv){
 if(argc!=4){puts("Usage: UltraDumpTriage dump-path local-symbol-dir local-image-dir");return 2;}
 for(int j=1;j<=3;j++)if(strstr(argv[j],"://")||strstr(argv[j],"*")||strstr(argv[j],"\\\\")){puts("Only local literal paths accepted.");return 2;}
 // Keep all symbol lookup local, including module-specified paths.
 SetEnvironmentVariableA("_NT_SYMBOL_PATH",argv[2]);SetEnvironmentVariableA("_NT_ALT_SYMBOL_PATH","");
 SetEnvironmentVariableA("_NT_EXECUTABLE_IMAGE_PATH",argv[3]); SetEnvironmentVariableA("_NT_SOURCE_PATH","");
 SetErrorMode(SEM_FAILCRITICALERRORS|SEM_NOOPENFILEERRORBOX);
 Debug d;HRESULT hr=DebugCreate(IID_IDebugClient,(void**)&d.client);if(FAILED(hr)){printf("DebugCreate 0x%08lx\n",(unsigned long)hr);return 3;}
 if(FAILED(d.client->QueryInterface(IID_IDebugControl,(void**)&d.ctrl))||FAILED(d.client->QueryInterface(IID_IDebugSymbols,(void**)&d.sy))||FAILED(d.client->QueryInterface(IID_IDebugSystemObjects,(void**)&d.sys)))return 4;
 // Forbid network paths for all debugger components. Never load a third-party debugger extension.
 hr=d.ctrl->AddEngineOptions(DEBUG_ENGOPT_DISALLOW_NETWORK_PATHS|DEBUG_ENGOPT_DISABLE_EXECUTION_COMMANDS|DEBUG_ENGOPT_NO_EXECUTE_REPEAT);if(FAILED(hr)){printf("Cannot enforce local-only debugger: 0x%lx\n",hr);return 5;}
 d.sy->SetSymbolOptions(SYMOPT_DEFERRED_LOADS|SYMOPT_FAIL_CRITICAL_ERRORS|SYMOPT_NO_PROMPTS|SYMOPT_SECURE);
 if(FAILED(d.sy->SetSymbolPath(argv[2]))||FAILED(d.sy->SetImagePath(argv[3])))return 5;
 hr=d.client->OpenDumpFile(argv[1]);if(FAILED(hr)){printf("OpenDumpFile 0x%08lx\n",(unsigned long)hr);return 6;}
 hr=d.ctrl->WaitForEvent(0,60000);if(FAILED(hr)){printf("WaitForEvent 0x%08lx\n",(unsigned long)hr);return 7;}
 ULONG ev=0,pid=0,tid=0,ne=0;DEBUG_LAST_EVENT_INFO_EXCEPTION ee={};ULONG used=0;
 d.ctrl->GetLastEventInformation(&ev,&pid,&tid,&ee,sizeof(ee),&used,nullptr,0,nullptr);
 if(ev!=DEBUG_EVENT_EXCEPTION||!used){puts("No recorded exception event.");return 8;}
 printf("Recorded exception 0x%08lx\n",(unsigned long)ee.ExceptionRecord.ExceptionCode);
 if(FAILED(d.sys->GetNumberThreads(&ne))||ne<1||ne>4096)return 9;
 std::vector<ULONG> ids(ne),os(ne);if(FAILED(d.sys->GetThreadIdsByIndex(0,ne,ids.data(),os.data())))return 10;
 printf("Dump threads %lu\n",(unsigned long)ne);int interesting=0;
 for(unsigned i=0;i<ne;i++){if(FAILED(d.sys->SetCurrentThreadId(ids[i])))continue;
 bool fault=ids[i]==tid;if(fault)d.ctrl->Execute(DEBUG_OUTCTL_IGNORE,".ecxr",DEBUG_EXECUTE_NOT_LOGGED|DEBUG_EXECUTE_NO_REPEAT);
 DEBUG_STACK_FRAME f[56]={};ULONG nf=0;d.ctrl->GetStackTrace(0,0,0,f,56,&nf);
 if(i<4||fault)printf("Unwind %lu: %lu\n",(unsigned long)os[i],(unsigned long)nf);bool graphics=false,own=false;char lines[56][380]={};
 for(unsigned k=0;k<nf;k++){ULONG index=0;ULONG64 base=0;char m[128]={};
 if(FAILED(d.sy->GetModuleByOffset(f[k].InstructionOffset,0,&index,&base)))continue;
 d.sy->GetModuleNames(index,base,nullptr,0,nullptr,m,sizeof(m),nullptr,nullptr,0,nullptr);
 const bool ours=!_stricmp(m,"UltraCore");own|=ours;
 graphics|=!_stricmp(m,"dxgi")||!_stricmp(m,"nvwgf2umx")||!_stricmp(m,"sl_dlss_g")||!_stricmp(m,"MFGUnlocker");
 if(ours){char sym[280]={};ULONG64 off=0;if(SUCCEEDED(d.sy->GetNameByOffset(f[k].InstructionOffset,sym,sizeof(sym),nullptr,&off))&&strstr(sym,"!")){
   snprintf(lines[k],380,"%s+0x%llx",sym,(unsigned long long)off);continue;
 }}
 snprintf(lines[k],380,"%s+0x%llx",m,(unsigned long long)(f[k].InstructionOffset-base));
 }
 if(!fault && !(graphics&&own))continue;interesting++;printf("TID %lu %s [%lu frames]\n",(unsigned long)os[i],fault?"fault":"other graphics/core",(unsigned long)nf);
 for(unsigned k=0;k<nf;k++)if(lines[k][0])printf("  %02u %s\n",k,lines[k]);
 }printf("Threads reported %d; concurrent stacks are context, not attribution.\n",interesting);
 d.client->EndSession(DEBUG_END_PASSIVE);return 0;
}