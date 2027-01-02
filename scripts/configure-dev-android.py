from pathlib import Path
import re
def update(path, replacements):
    p=Path(path); s=p.read_text()
    for pattern,value in replacements:
        s,n=re.subn(pattern,value,s)
        if n!=1: raise SystemExit(f'Expected one match for {pattern} in {path}, got {n}')
    p.write_text(s)
update('android/variables.gradle',[(r'(compileSdkVersion\s*=\s*)\d+',r'\g<1>36'),(r'(targetSdkVersion\s*=\s*)\d+',r'\g<1>36'),(r'(minSdkVersion\s*=\s*)\d+',r'\g<1>24')])
update('android/build.gradle',[(r'(com\.android\.tools\.build:gradle:)[0-9.]+',r'\g<1>8.10.1')])
update('android/app/build.gradle',[(r'(versionName\s+)"[^"]+"',r'\g<1>"1.0.2-dev.13"'),(r'(versionCode\s+)\d+',r'\g<1>13')])
