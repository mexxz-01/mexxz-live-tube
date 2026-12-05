$ErrorActionPreference = "Stop"

$SdkDir = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
$BuildTools = "$SdkDir\build-tools\34.0.0"
$AndroidJar = "$SdkDir\platforms\android-34\android.jar"
$Adb = "$SdkDir\platform-tools\adb.exe"

$Root = $PSScriptRoot
$AppMain = "$Root\app\src\main"
$Out = "$Root\build"
$GenDir = "$Out\gen"
$ResOut = "$Out\res_flat"
$ObjDir = "$Out\classes"
$DexDir = "$Out\dex"
$Keystore = "$Root\debug.keystore"

Remove-Item -Recurse -Force $Out -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $GenDir, $ResOut, $ObjDir, $DexDir | Out-Null

Write-Host "[1/6] Compiling resources with aapt2..."
& "$BuildTools\aapt2.exe" compile --dir "$AppMain\res" -o "$ResOut\resources.zip"
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

Write-Host "[2/6] Linking APK base & generating R.java..."
$LinkArgs = @(
    "link",
    "-I", $AndroidJar,
    "--manifest", "$AppMain\AndroidManifest.xml",
    "--java", $GenDir,
    "-o", "$Out\unaligned.apk",
    "$ResOut\resources.zip"
)
if (Test-Path "$AppMain\assets") {
    $LinkArgs += @("-A", "$AppMain\assets")
}
& "$BuildTools\aapt2.exe" @LinkArgs
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

Write-Host "[3/6] Compiling Java sources..."
$JavaFiles = Get-ChildItem -Recurse -Filter "*.java" -Path "$AppMain\java", $GenDir | ForEach-Object { $_.FullName }
& javac -encoding UTF-8 --release 11 -classpath $AndroidJar -d $ObjDir @JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

Write-Host "[4/6] Translating bytecode to DEX with d8..."
$ClassFiles = Get-ChildItem -Recurse -Filter "*.class" -Path $ObjDir | ForEach-Object { $_.FullName }
& "$BuildTools\d8.bat" --min-api 26 --lib $AndroidJar --output $DexDir @ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

Write-Host "[5/6] Packaging & aligning APK..."
Copy-Item "$Out\unaligned.apk" "$Out\with_dex.apk"
Push-Location $DexDir
& jar uf "$Out\with_dex.apk" classes.dex
Pop-Location

& "$BuildTools\zipalign.exe" -f 4 "$Out\with_dex.apk" "$Out\aligned.apk"
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

if (-not (Test-Path $Keystore)) {
    Write-Host "Creating debug keystore..."
    & keytool -genkey -v -keystore $Keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US" | Out-Null
}

Write-Host "[6/6] Signing APK..."
$FinalApk = "$Root\PulseSubLive.apk"
& "$BuildTools\apksigner.bat" sign --ks $Keystore --ks-pass pass:android --key-pass pass:android --out $FinalApk "$Out\aligned.apk"
if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }

Write-Host "Built APK: $FinalApk"

if ($args -contains "--install") {
    Write-Host "Installing onto ADB device..."
    $Devices = & $Adb devices | Select-String "\tdevice$" | ForEach-Object { ($_ -split "\t")[0].Trim() }
    $Target = $Devices | Where-Object { $_ -notlike "emulator-*" } | Select-Object -First 1
    if (-not $Target) { $Target = $Devices | Select-Object -First 1 }
    if (-not $Target) { throw "No ADB device attached" }
    Write-Host "Target device: $Target"
    & $Adb -s $Target install -r $FinalApk
    if ($LASTEXITCODE -ne 0) { throw "adb install failed" }
    & $Adb -s $Target reverse tcp:4173 tcp:4173 2>$null
    & $Adb -s $Target shell am start -W -n "com.mexxz.pulsesub/.MainActivity"
}
