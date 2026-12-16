param([Parameter(Mandatory=$true)][string]$Folder)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $voice.SelectVoice('Microsoft Zira Desktop')
    $voice.Rate = 0
    $line = [System.IO.File]::ReadAllText((Join-Path $Folder 'line.txt'))
    $voice.SetOutputToWaveFile((Join-Path $Folder 'speech.wav'))
    $voice.Speak($line)
} finally {
    $voice.Dispose()
}
