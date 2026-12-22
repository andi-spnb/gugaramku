# GuGaramKu Print Bridge - PC1 (Windows, printer Epson TM-U220 via USB)
# Polling antrean cetak GuGaramKu lalu kirim ESC/POS ke printer Windows.
#
# Cara pakai (di PC1, PowerShell):
#   1. Edit $BaseUrl, $Email, $Password di bawah.
#   2. Jalankan: powershell -ExecutionPolicy Bypass -File gugaramku-print-bridge.ps1
#   3. Biarkan jendela ini terbuka selama toko beroperasi.
#
# Printer: $PrinterName = nama persis printer di Windows (Control Panel > Devices and Printers).
#          Kosongkan ("") untuk pakai printer default Windows.

$BaseUrl   = "https://gugaramku.spnbdigital.id"
$Email     = "owner@gugaramku.spnbdigital.id"
$Password  = "GANTI_PASSWORD_INI"
$PrinterName = ""
$PollSeconds = 3

function Get-AuthToken {
    $csrfRes = Invoke-WebRequest -Uri "$BaseUrl/api/auth/csrf" -UseBasicParsing -SessionVariable session
    $csrf = ($csrfRes.Content | ConvertFrom-Json).csrfToken
    $body = @{
        csrfToken = $csrf
        email     = $Email
        password  = $Password
        json      = "true"
    }
    Invoke-RestMethod -Uri "$BaseUrl/api/auth/callback/credentials" -Method Post -Body $body -WebSession $session | Out-Null
    return $session
}

function ConvertTo-EscPosBytes {
    param([string]$PayloadJson, [int]$Columns = 42)
    $items = $PayloadJson | ConvertFrom-Json
    $bytes = New-Object System.Collections.Generic.List[byte]

    function Add-Text([string]$s, [bool]$bold = $false, [bool]$center = $false, [int]$w = 1, [int]$h = 1) {
        if ($center) { $bytes.AddRange([byte[]](0x1B, 0x61, 0x01)) } else { $bytes.AddRange([byte[]](0x1B, 0x61, 0x00)) }
        if ($bold) { $bytes.AddRange([byte[]](0x1B, 0x45, 0x01)) } else { $bytes.AddRange([byte[]](0x1B, 0x45, 0x00)) }
        if ($w -gt 1 -or $h -gt 1) {
            $ww = [Math]::Min(8, [Math]::Max(1, $w))
            $hh = [Math]::Min(8, [Math]::Max(1, $h))
            $n = ($hh - 1) * 16 + ($ww - 1)
            $bytes.AddRange([byte[]](0x1D, 0x21, [byte]$n))
        }
        $enc = [System.Text.Encoding]::GetEncoding(858)
        $bytes.AddRange($enc.GetBytes(($s -replace "`r?`n", " ") + "`n"))
        $bytes.AddRange([byte[]](0x1B, 0x45, 0x00))
        $bytes.AddRange([byte[]](0x1D, 0x21, 0x00))
        $bytes.AddRange([byte[]](0x1B, 0x61, 0x00))
    }

    function Add-Divider {
        # Panjang garis mengikuti baris teks terpanjang yang sudah dibuat
        # server (job dibuat dengan kolom sesuai pengaturan printerSize).
        $maxLen = 0
        foreach ($it in $items) {
            if ($it.type -eq "text" -and $it.value) {
                foreach ($ln in ($it.value -split "`n")) {
                    if ($ln.Length -gt $maxLen) { $maxLen = $ln.Length }
                }
            }
        }
        if ($maxLen -lt 16) { $maxLen = 16 }
        if ($maxLen -gt 48) { $maxLen = 48 }
        $line = "-" * $maxLen
        $enc = [System.Text.Encoding]::GetEncoding(858)
        $bytes.AddRange($enc.GetBytes($line + "`n"))
    }

    foreach ($item in $items) {
        switch ($item.type) {
            "text" {
                $style = $item.style
                $bold = $false; $center = $false; $w = 1; $h = 1
                if ($null -ne $style) {
                    if ($style.bold -eq $true) { $bold = $true }
                    if ($style.align -eq "center") { $center = $true }
                    if ($style.widthMultiplier)  { $w = [int]$style.widthMultiplier }
                    if ($style.heightMultiplier) { $h = [int]$style.heightMultiplier }
                }
                Add-Text -s $item.value -bold $bold -center $center -w $w -h $h
            }
            "divider" { Add-Divider }
            "feed" {
                $n = if ($item.lines) { [int]$item.lines } else { 1 }
                for ($i = 0; $i -lt $n; $i++) { $bytes.AddRange([byte[]](0x0A)) }
            }
            "cut" {
                # TM-U220 tidak punya autocut: feed saja agar struk bisa dirobek.
                $n = if ($item.feedBefore) { [int]$item.feedBefore } else { 3 }
                for ($i = 0; $i -lt $n; $i++) { $bytes.AddRange([byte[]](0x0A)) }
            }
            "barcode" {
                # CODE128 native TM-U220 (GS k). HRI di bawah.
                $value = [string]$item.value
                $enc = [System.Text.Encoding]::GetEncoding(858)
                $bytes.AddRange([byte[]](0x1D, 0x68, 0x50))   # tinggi 80 dots
                $bytes.AddRange([byte[]](0x1D, 0x77, 0x02))   # lebar modul 2
                $bytes.AddRange([byte[]](0x1D, 0x48, 0x02))   # HRI below
                $bytes.AddRange([byte[]](0x1D, 0x66, 0x01))   # font A
                $bytes.AddRange([byte[]](0x1D, 0x6B, 0x49))   # CODE128
                $b = $enc.GetBytes($value)
                $bytes.AddRange([byte[]]@([byte]$b.Length))
                $bytes.AddRange($b)
                $bytes.AddRange([byte[]](0x0A))
            }
            "qrcode" {
                # TM-U220 punya QR di beberapa model firmware; kalau tidak, dilewati.
                # Aman: QR diganti teks nomor (sudah tercetak di atas).
            }
            "image" {
                # Logo toko: agent v1 belum render gambar (TM-U220 dot matrix, logo jarang terpakai).
            }
            default { }
        }
    }
    return $bytes.ToArray()
}

function Send-ToPrinter {
    param([byte[]]$Data, [string]$Printer)
    $tempFile = [System.IO.Path]::GetTempFileName()
    [System.IO.File]::WriteAllBytes($tempFile, $Data)
    try {
        if ([string]::IsNullOrEmpty($Printer)) {
            # Raw print ke printer default via WinSpool
            $rawHelper = Join-Path $PSScriptRoot "rawprint.ps1"
            & $rawHelper -FileName $tempFile
        } else {
            $rawHelper = Join-Path $PSScriptRoot "rawprint.ps1"
            & $rawHelper -FileName $tempFile -PrinterName $Printer
        }
        # Beri jeda kecil agar spooler Windows sempat menyerap job sebelum
        # file sementara dihapus; tidak mengubah perilaku cetak.
        Start-Sleep -Milliseconds 200
    } finally {
        Remove-Item $tempFile -ErrorAction SilentlyContinue
    }
}

function Get-PrinterColumns {
    # TM-U220: 42 kolom font A (76mm). Default 42.
    return 42
}

# ============ MAIN LOOP ============
Write-Host "=== GuGaramKu Print Bridge ===" -ForegroundColor Cyan
Write-Host "Server   : $BaseUrl"
Write-Host "Printer  : $(if ($PrinterName) { $PrinterName } else { '(default Windows)' })"
Write-Host "Polling  : setiap $PollSeconds detik"
Write-Host ""

$session = $null
# Set nomor struk yang sudah dicetak pada sesi bridge ini (anti-duplikat:
# job lama untuk nomor yang sama tidak dicetak ulang meski masih PENDING).
$printedThisSession = New-Object 'System.Collections.Generic.HashSet[string]'

while ($true) {
    try {
        if ($null -eq $session) {
            Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Login ke server..." -ForegroundColor Yellow
            $session = Get-AuthToken
            Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Login OK" -ForegroundColor Green
        }

        $res = Invoke-RestMethod -Uri "$BaseUrl/api/print-jobs?status=PENDING&take=10" -WebSession $session
        if ($res.success -and $res.data.Count -gt 0) {
            foreach ($job in $res.data) {
                Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Mencetak job $($job.nomor)..." -ForegroundColor Cyan
                # Tandai PRINTING dulu agar tidak diambil agent lain
                $null = Invoke-RestMethod -Uri "$BaseUrl/api/print-jobs/$($job.id)/status" -Method Patch `
                    -Body (@{ status = "PRINTING" } | ConvertTo-Json) -ContentType "application/json" -WebSession $session
                try {
                    # Anti-duplikat: kalau nomor ini sudah dicetak pada sesi bridge
                    # ini (job lama masih PENDING karena bridge sempat mati),
                    # jangan cetak ulang; tandai FAILED agar keluar dari antrean.
                    if ($printedThisSession.Contains($job.nomor)) {
                        $null = Invoke-RestMethod -Uri "$BaseUrl/api/print-jobs/$($job.id)/status" -Method Patch `
                            -Body (@{ status = "FAILED"; error = "Duplikat: nomor sudah dicetak sesi ini" } | ConvertTo-Json) -ContentType "application/json" -WebSession $session
                        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Duplikat $($job.nomor) dilewati (sudah dicetak sesi ini)" -ForegroundColor Yellow
                        continue
                    }
                    $bytes = ConvertTo-EscPosBytes -PayloadJson $job.payload -Columns (Get-PrinterColumns)
                    Send-ToPrinter -Data $bytes -Printer $PrinterName
                    $null = Invoke-RestMethod -Uri "$BaseUrl/api/print-jobs/$($job.id)/status" -Method Patch `
                        -Body (@{ status = "DONE"; printerName = $PrinterName } | ConvertTo-Json) -ContentType "application/json" -WebSession $session
                    $printedThisSession.Add($job.nomor) | Out-Null
                    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Job $($job.nomor) DONE" -ForegroundColor Green
                } catch {
                    $err = $_.Exception.Message
                    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] GAGAL: $err" -ForegroundColor Red
                    $null = Invoke-RestMethod -Uri "$BaseUrl/api/print-jobs/$($job.id)/status" -Method Patch `
                        -Body (@{ status = "FAILED"; error = $err } | ConvertTo-Json) -ContentType "application/json" -WebSession $session
                }
            }
        }
    } catch {
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Error: $($_.Exception.Message)" -ForegroundColor Red
        # Session expired atau server tidak bisa dihubungi: reset & login ulang
        $session = $null
    }
    Start-Sleep -Seconds $PollSeconds
}
