# Ultra shader keys

R5 uses the translator source fingerprint, effective settings and program contents for the disk cache. This is the same key mode as the R5 test build. Do not copy digest files from earlier releases. To inspect the current build, run 'UltraCore.exe shader-key'.

A release maintainer may generate an optional new table with 'UltraCore.exe shader-manifest --check --jobs 3 --out <new-directory> <path-to-shaders.rpf>' using a local game installation and the SDK validator. Set TEMP and TMP to a directory on the development drive. Publish the entire verified manifest together with all five profile tables or none of them. A change to this mode can require warming the cache again. Never ship cache files, personal paths or game data in an update.
