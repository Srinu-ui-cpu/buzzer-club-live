$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$Speaker = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$VoiceNames = @{}
foreach ($Gender in @('Male', 'Female')) {
    $Voice = $Speaker.GetInstalledVoices() | Where-Object {
        $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en' -and $_.VoiceInfo.Gender -eq $Gender
    } | Select-Object -First 1
    if (!$Voice) { throw "Install an English $Gender voice in Windows Speech settings." }
    $VoiceNames[$Gender] = $Voice.VoiceInfo.Name
}
[Console]::WriteLine('ready')
while ($null -ne ($Job = [Console]::ReadLine())) {
    $Wave = [IO.MemoryStream]::new()
    try {
        $Line = ConvertFrom-Json -InputObject $Job
        $Speaker.SelectVoice($VoiceNames[$Line.gender]); $Speaker.Rate = 0
        $Speaker.SetOutputToWaveStream($Wave)
        $Speaker.Speak($Line.text)
        $Speaker.SetOutputToNull()
        [Console]::WriteLine([Convert]::ToBase64String($Wave.ToArray()))
    } catch {
        [Console]::WriteLine('error')
    } finally { $Wave.Dispose() }
}
$Speaker.Dispose()
