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
    param([string]$PayloadJson, [int]$Columns = 34)
    $allItems = $PayloadJson | ConvertFrom-Json
    # Item pertama bisa berupa meta (type: 'meta', paper: '58mm'|'80mm') yang
    # memberi tahu jumlah kolom printer dari konfigurasi server. Lewati saat cetak.
    $items = $allItems
    if ($allItems.Count -gt 0 -and $allItems[0].type -eq "meta") {
        if ($allItems[0].paper -eq "58mm") { $Columns = 32 } else { $Columns = 34 }
        $items = $allItems | Select-Object -Skip 1
    }
    $bytes = New-Object System.Collections.Generic.List[byte]
    # ESC @: reset printer ke kondisi awal di awal setiap struk.
    $bytes.AddRange([byte[]](0x1B, 0x40))

    function Add-Text([string]$s, [bool]$bold = $false, [bool]$center = $false, [int]$w = 1, [int]$h = 1) {
        # Ukuran + bold memakai SATU perintah ESC ! n (0x1B 0x21) — printer
        # TM-U220 ini TIDAK merespons GS ! (0x1D 0x21) untuk ukuran font,
        # dan ESC E (bold) yang dikirim sebelum/ sesudah GS ! membuat ukuran
        # diabaikan. ESC ! menggabungkan semuanya dalam satu byte:
        #   bit 3 (0x08) emphasized/bold, bit 4 (0x10) double-height,
        #   bit 5 (0x20) double-width, bit 7 (0x80) underline.
        if ($center) { $bytes.AddRange([byte[]](0x1B, 0x61, 0x01)) } else { $bytes.AddRange([byte[]](0x1B, 0x61, 0x00)) }
        $n = 0
        if ($bold) { $n = $n -bor 0x08 }
        if ($h -gt 1) { $n = $n -bor 0x10 }
        if ($w -gt 1) { $n = $n -bor 0x20 }
        $bytes.AddRange([byte[]](0x1B, 0x21, [byte]$n))
        $enc = [System.Text.Encoding]::GetEncoding(858)
        $bytes.AddRange($enc.GetBytes(($s -replace "`r?`n", " ") + "`n"))
        # Reset penuh setelah tiap baris: ESC ! 0 (ukuran+bold normal).
        $bytes.AddRange([byte[]](0x1B, 0x21, 0x00))
        $bytes.AddRange([byte[]](0x1B, 0x61, 0x00))
    }

    function Add-Divider {
        # Garis pemisah selebar area cetak (jumlah kolom font A printer),
        # konsisten dengan garis putus-putus selebar penuh di preview kasir.
        # $Columns diambil dari param ConvertTo-EscPosBytes (42 utk 80mm,
        # 32 utk 58mm) — sama dengan sumber konfigurasi receipt-config.ts.
        $line = "-" * ($Columns - 1)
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
                # Potong kertas: feed dulu, lalu perintah potong parsial
                # (GS V 1). TM-U220B punya autocutter; model tanpa cutter
                # mengabaikan perintah ini dengan aman (struk tetap bisa dirobek).
                $n = if ($item.feedBefore) { [int]$item.feedBefore } else { 3 }
                for ($i = 0; $i -lt $n; $i++) { $bytes.AddRange([byte[]](0x0A)) }
                $bytes.AddRange([byte[]](0x1D, 0x56, 0x01))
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
    # TM-U220 diukur: 34 kolom font A muat pada kertas 80mm (mode lebar sempit). Default 34.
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
