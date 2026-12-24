# Generic command-list hooks for mesh batching: each stub saves the argument registers (rcx, rdx, r8, r9,
# xmm0-3), calls FlushAndOrig(self, slot), which emits the list's pending emulated mesh draws and returns the
# original function for that slot, then restores the registers and jumps there with the caller's stack intact.
    .text
.macro GENHOOK idx
    .globl GenHook_\idx
    .p2align 4
GenHook_\idx:
    .seh_proc GenHook_\idx
    push %rcx
    .seh_pushreg %rcx
    push %rdx
    .seh_pushreg %rdx
    push %r8
    .seh_pushreg %r8
    push %r9
    .seh_pushreg %r9
    sub $0x68, %rsp
    .seh_stackalloc 0x68
    .seh_endprologue
    movdqu %xmm0, 0x20(%rsp)
    movdqu %xmm1, 0x30(%rsp)
    movdqu %xmm2, 0x40(%rsp)
    movdqu %xmm3, 0x50(%rsp)
    mov $\idx, %edx
    call FlushAndOrig
    movdqu 0x20(%rsp), %xmm0
    movdqu 0x30(%rsp), %xmm1
    movdqu 0x40(%rsp), %xmm2
    movdqu 0x50(%rsp), %xmm3
    add $0x68, %rsp
    pop %r9
    pop %r8
    pop %rdx
    pop %rcx
    jmp *%rax
    .seh_endproc
.endm

    GENHOOK 0
    GENHOOK 1
    GENHOOK 2
    GENHOOK 3
    GENHOOK 4
    GENHOOK 5
    GENHOOK 6
    GENHOOK 7
    GENHOOK 8
    GENHOOK 9
    GENHOOK 10
    GENHOOK 11
    GENHOOK 12
    GENHOOK 13
    GENHOOK 14
    GENHOOK 15
    GENHOOK 16
    GENHOOK 17
    GENHOOK 18
    GENHOOK 19
    GENHOOK 20
    GENHOOK 21
    GENHOOK 22
    GENHOOK 23
    GENHOOK 24
    GENHOOK 25
    GENHOOK 26
    GENHOOK 27
    GENHOOK 28
    GENHOOK 29
    GENHOOK 30
    GENHOOK 31
    GENHOOK 32
    GENHOOK 33
    GENHOOK 34
    GENHOOK 35
    GENHOOK 36
    GENHOOK 37
    GENHOOK 38
    GENHOOK 39
    GENHOOK 40
    GENHOOK 41
    GENHOOK 42
    GENHOOK 43
    GENHOOK 44
    GENHOOK 45
    GENHOOK 46
    GENHOOK 47
    GENHOOK 48
    GENHOOK 49
    GENHOOK 50
    GENHOOK 51
    GENHOOK 52
    GENHOOK 53
    GENHOOK 54
    GENHOOK 55
    GENHOOK 56
    GENHOOK 57
    GENHOOK 58
    GENHOOK 59
    GENHOOK 60
    GENHOOK 61
    GENHOOK 62
    GENHOOK 63
    GENHOOK 64
    GENHOOK 65
    GENHOOK 66
    GENHOOK 67
    GENHOOK 68
    GENHOOK 69
    GENHOOK 70
    GENHOOK 71
    GENHOOK 72
    GENHOOK 73
    GENHOOK 74
    GENHOOK 75
    GENHOOK 76
    GENHOOK 77
    GENHOOK 78
    GENHOOK 79
    GENHOOK 80
    GENHOOK 81
    GENHOOK 82
    GENHOOK 83
    GENHOOK 84
    GENHOOK 85
    GENHOOK 86
    GENHOOK 87
    GENHOOK 88
    GENHOOK 89
    GENHOOK 90
    GENHOOK 91
    GENHOOK 92
    GENHOOK 93
    GENHOOK 94
    GENHOOK 95

    .section .rdata
    .globl GenHookTable
    .p2align 3
GenHookTable:
    .quad GenHook_0
    .quad GenHook_1
    .quad GenHook_2
    .quad GenHook_3
    .quad GenHook_4
    .quad GenHook_5
    .quad GenHook_6
    .quad GenHook_7
    .quad GenHook_8
    .quad GenHook_9
    .quad GenHook_10
    .quad GenHook_11
    .quad GenHook_12
    .quad GenHook_13
    .quad GenHook_14
    .quad GenHook_15
    .quad GenHook_16
    .quad GenHook_17
    .quad GenHook_18
    .quad GenHook_19
    .quad GenHook_20
    .quad GenHook_21
    .quad GenHook_22
    .quad GenHook_23
    .quad GenHook_24
    .quad GenHook_25
    .quad GenHook_26
    .quad GenHook_27
    .quad GenHook_28
    .quad GenHook_29
    .quad GenHook_30
    .quad GenHook_31
    .quad GenHook_32
    .quad GenHook_33
    .quad GenHook_34
    .quad GenHook_35
    .quad GenHook_36
    .quad GenHook_37
    .quad GenHook_38
    .quad GenHook_39
    .quad GenHook_40
    .quad GenHook_41
    .quad GenHook_42
    .quad GenHook_43
    .quad GenHook_44
    .quad GenHook_45
    .quad GenHook_46
    .quad GenHook_47
    .quad GenHook_48
    .quad GenHook_49
    .quad GenHook_50
    .quad GenHook_51
    .quad GenHook_52
    .quad GenHook_53
    .quad GenHook_54
    .quad GenHook_55
    .quad GenHook_56
    .quad GenHook_57
    .quad GenHook_58
    .quad GenHook_59
    .quad GenHook_60
    .quad GenHook_61
    .quad GenHook_62
    .quad GenHook_63
    .quad GenHook_64
    .quad GenHook_65
    .quad GenHook_66
    .quad GenHook_67
    .quad GenHook_68
    .quad GenHook_69
    .quad GenHook_70
    .quad GenHook_71
    .quad GenHook_72
    .quad GenHook_73
    .quad GenHook_74
    .quad GenHook_75
    .quad GenHook_76
    .quad GenHook_77
    .quad GenHook_78
    .quad GenHook_79
    .quad GenHook_80
    .quad GenHook_81
    .quad GenHook_82
    .quad GenHook_83
    .quad GenHook_84
    .quad GenHook_85
    .quad GenHook_86
    .quad GenHook_87
    .quad GenHook_88
    .quad GenHook_89
    .quad GenHook_90
    .quad GenHook_91
    .quad GenHook_92
    .quad GenHook_93
    .quad GenHook_94
    .quad GenHook_95
