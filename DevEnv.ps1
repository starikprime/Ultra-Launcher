#Requires -Version 7.2
param([ValidateRange(1,64)][int]$Jobs=2)
. "$PSScriptRoot\Laptop.ps1" Env -Jobs $Jobs
