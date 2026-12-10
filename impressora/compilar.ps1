# Compila a Impressora Pede Aki (Windows 7 e Windows 10/11), assina e publica em public/agente-impressora.
# Uso:  powershell -ExecutionPolicy Bypass -File impressora\compilar.ps1
# Antes de publicar uma versao nova, suba VERSAO em ImpressoraPedeaki.cs (o vigia so aceita versao maior).
$ErrorActionPreference = 'Stop'
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$raiz = Split-Path -Parent $aqui
$saida = Join-Path $raiz 'public\agente-impressora'
$chave = Join-Path $env:USERPROFILE 'PedeakiChaves\vigia-chave-privada.xml'
if (-not (Test-Path $chave)) { throw "Chave privada nao encontrada em $chave. Sem ela as lojas nao aceitam atualizacao." }
New-Item -ItemType Directory -Force $saida | Out-Null

$fonte = Join-Path $aqui 'ImpressoraPedeaki.cs'
$icone = Join-Path $raiz 'build\icon.ico'
$versao = [regex]::Match([IO.File]::ReadAllText($fonte), 'VERSAO = "([0-9.]+)"').Groups[1].Value
if (-not $versao) { throw 'Nao achei a VERSAO no fonte.' }

$alvos = @(
    @{ nome = 'win10'; arquivo = 'ImpressoraPedeaki.exe';      csc = "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe"; define = '-define:NET4' },
    @{ nome = 'win7';  arquivo = 'ImpressoraPedeaki-Win7.exe'; csc = "$env:WINDIR\Microsoft.NET\Framework\v3.5\csc.exe";       define = '-define:NET35' }
)

$rsa = New-Object System.Security.Cryptography.RSACryptoServiceProvider((New-Object System.Security.Cryptography.CspParameters(24)))
$rsa.PersistKeyInCsp = $false
$rsa.FromXmlString([IO.File]::ReadAllText($chave))

$info = @{ versao = $versao }
foreach ($a in $alvos) {
    $exe = Join-Path $saida $a.arquivo
    & $a.csc -nologo -target:winexe -platform:anycpu -optimize+ $a.define "-win32icon:$icone" "-out:$exe" -r:System.dll -r:System.Drawing.dll -r:System.Windows.Forms.dll $fonte
    if ($LASTEXITCODE -ne 0) { throw "Falha ao compilar $($a.nome)" }
    $assinatura = [Convert]::ToBase64String($rsa.SignData([IO.File]::ReadAllBytes($exe), [System.Security.Cryptography.CryptoConfig]::MapNameToOID('SHA256')))
    $info[$a.nome] = @{ arquivo = "/agente-impressora/$($a.arquivo)"; assinatura = $assinatura; tamanho = (Get-Item $exe).Length }
    "OK $($a.nome): $($a.arquivo) ($((Get-Item $exe).Length) bytes)"
}
[IO.File]::WriteAllText((Join-Path $saida 'versao.json'), ($info | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding($false)))
"Publicado em $saida (versao $versao). Falta o commit e o push."
