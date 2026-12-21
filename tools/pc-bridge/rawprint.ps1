# rawprint.ps1 - kirim file raw bytes ke printer Windows via WinSpool.
# Sumber pola: dokumentasi WinSpool C# raw printer helper, di-port ke PowerShell.
param(
    [Parameter(Mandatory = $true)][string]$FileName,
    [string]$PrinterName = ""
)

Add-Type -Namespace WinSpool -Name RawPrinter -MemberDefinition @"
    [DllImport("winspool.Drv", SetLastError = true, CharSet = CharSet.Ansi)]
    public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);
    [DllImport("winspool.Drv", SetLastError = true)]
    public static extern bool ClosePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", SetLastError = true, CharSet = CharSet.Ansi)]
    public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In] ref DOCINFOA di);
    [DllImport("winspool.Drv", SetLastError = true)]
    public static extern bool EndDocPrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", SetLastError = true)]
    public static extern bool StartPagePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", SetLastError = true)]
    public static extern bool EndPagePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", SetLastError = true)]
    public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct DOCINFOA {
        [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
        [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
        [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
    }
"@

if (-not [System.IO.File]::Exists($FileName)) {
    throw "File tidak ditemukan: $FileName"
}

$bytes = [System.IO.File]::ReadAllBytes($FileName)
if ($bytes.Length -eq 0) { throw "File kosong" }

$hPrinter = [IntPtr]::Zero
if (-not [WinSpool.RawPrinter]::OpenPrinter($PrinterName, [ref]$hPrinter, [IntPtr]::Zero)) {
    throw "Gagal membuka printer '$PrinterName' (Win32 error $([System.Runtime.InteropServices.Marshal]::GetLastWin32Error()))"
}

try {
    $di = New-Object WinSpool.RawPrinter+DOCINFOA
    $di.pDocName = "GuGaramKu Struk"
    $di.pDataType = "RAW"

    if (-not [WinSpool.RawPrinter]::StartDocPrinter($hPrinter, 1, [ref]$di)) {
        throw "StartDocPrinter gagal (error $([System.Runtime.InteropServices.Marshal]::GetLastWin32Error()))"
    }
    if (-not [WinSpool.RawPrinter]::StartPagePrinter($hPrinter)) {
        throw "StartPagePrinter gagal"
    }

    $pUnmanagedBytes = [System.Runtime.InteropServices.Marshal]::AllocHGlobal($bytes.Length)
    try {
        [System.Runtime.InteropServices.Marshal]::Copy($bytes, 0, $pUnmanagedBytes, $bytes.Length)
        $written = 0
        if (-not [WinSpool.RawPrinter]::WritePrinter($hPrinter, $pUnmanagedBytes, $bytes.Length, [ref]$written)) {
            throw "WritePrinter gagal (error $([System.Runtime.InteropServices.Marshal]::GetLastWin32Error()))"
        }
        if ($written -ne $bytes.Length) {
            throw "Sebagian data gagal ditulis ($written dari $($bytes.Length) byte)"
        }
    } finally {
        [System.Runtime.InteropServices.Marshal]::FreeHGlobal($pUnmanagedBytes)
    }

    if (-not [WinSpool.RawPrinter]::EndPagePrinter($hPrinter)) { throw "EndPagePrinter gagal" }
    if (-not [WinSpool.RawPrinter]::EndDocPrinter($hPrinter)) { throw "EndDocPrinter gagal" }
} finally {
    [WinSpool.RawPrinter]::ClosePrinter($hPrinter) | Out-Null
}

Write-Host "Terakhir: $($bytes.Length) byte terkirim ke printer."
