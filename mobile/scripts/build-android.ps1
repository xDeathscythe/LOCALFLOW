# Builds the installable APK for Android phones on Windows: mobile/dist/LocalFlow-<version>.apk
# Needs the Android SDK (ANDROID_HOME), a JDK 17 or 21 (JAVA_HOME) and `npm install` in mobile/.
param([string]$Architectures = 'arm64-v8a,x86_64', [string]$GradleMemory = '2560m')
$ErrorActionPreference = 'Stop'
$mobile = Split-Path $PSScriptRoot
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
$env:NODE_ENV = 'production'; $env:CI = '1'
Push-Location $mobile
try {
  if (-not (Test-Path android)) { npx expo prebuild --platform android --no-install; if ($LASTEXITCODE) { throw 'The Android project could not be created.' } }
  Push-Location android
  try { & .\gradlew.bat :app:assembleRelease --init-script ..\scripts\short-paths.gradle "-PreactNativeArchitectures=$Architectures" --no-daemon --max-workers=4 "-Dorg.gradle.jvmargs=-Xmx$GradleMemory -XX:MaxMetaspaceSize=768m" '-Pkotlin.compiler.execution.strategy=in-process'; if ($LASTEXITCODE) { throw 'The build failed.' } }
  finally { Pop-Location }
  $version = (Get-Content app.json -Raw | ConvertFrom-Json).expo.version
  New-Item -ItemType Directory -Force dist | Out-Null
  Copy-Item android\app\build\outputs\apk\release\app-release.apk "dist\LocalFlow-$version.apk" -Force
  # Gradle signs with the template's key, which everybody has. LOCALFLOW_KEYSTORE is a private one, with its password in <keystore>.pass.
  if ($env:LOCALFLOW_KEYSTORE) {
    $tools = Get-ChildItem "$env:ANDROID_HOME\build-tools" -Directory | Sort-Object { [version]($_.Name -replace '-.*') } | Select-Object -Last 1
    & "$($tools.FullName)\apksigner.bat" sign --v4-signing-enabled false --ks $env:LOCALFLOW_KEYSTORE --ks-pass "file:$env:LOCALFLOW_KEYSTORE.pass" "dist\LocalFlow-$version.apk"; if ($LASTEXITCODE) { throw 'The APK could not be signed.' }
  }
  "Built $mobile\dist\LocalFlow-$version.apk"
} finally { Pop-Location }
