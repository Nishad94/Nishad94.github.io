# Register this script as FOGSPLIT on the dedicated Windows AppStream image.
$ErrorActionPreference = 'Stop'
$code = $env:APPSTREAM_SESSION_CONTEXT
if ($code -cnotmatch '\A(nyc|sf|stadium)-[a-z0-9]{1,7}\z') {
    throw 'Invalid FOGSPLIT map and seed.'
}
$edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
Start-Process -Wait -FilePath $edge -ArgumentList "--kiosk https://nishad.ai/fogsplit/#seed=$code --edge-kiosk-type=fullscreen --no-first-run"
