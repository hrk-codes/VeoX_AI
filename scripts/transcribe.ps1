$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$audio = New-Object System.IO.MemoryStream
$recognizer = New-Object System.Speech.Recognition.SpeechRecognitionEngine([cultureinfo]'en-US')
try {
    [Console]::OpenStandardInput().CopyTo($audio)
    $audio.Position = 0
    $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,16,1)
    $recognizer.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
    $recognizer.SetInputToAudioStream($audio, $format)
    $phrases = @()
    while ($result = $recognizer.Recognize()) {
        if ($result.Text) { $phrases += $result.Text }
    }
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    [Console]::Write($phrases -join ' ')
} finally {
    $recognizer.Dispose()
    $audio.Dispose()
}
