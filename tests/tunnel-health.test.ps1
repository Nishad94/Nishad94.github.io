$ErrorActionPreference = 'Stop'
$WarningPreference = 'SilentlyContinue'
. (Join-Path $PSScriptRoot '..\inference\windows\Tunnel-Health.ps1')

function Invoke-RestMethod {
    param($Uri, $Headers, $TimeoutSec, $MaximumRedirection, $ErrorAction)
    if ($Uri -ne 'https://synthetic.example/healthz' -or
        $Headers.Authorization -ne 'Bearer synthetic-test-token' -or
        $MaximumRedirection -ne 0) {
        throw 'Health probe did not preserve the authenticated, non-redirecting request.'
    }
    $action = $script:actions[$script:calls]
    $script:calls++
    switch ($action) {
        'ok' { return @{ status = 'ok' } }
        'unhealthy' { return @{ status = 'unavailable' } }
        'network' { throw [System.Net.Http.HttpRequestException]::new('Synthetic connection failure.') }
        'timeout' { throw [System.Threading.Tasks.TaskCanceledException]::new('Synthetic timeout.') }
        'http' {
            $response = [System.Net.Http.HttpResponseMessage]::new([System.Net.HttpStatusCode]::ServiceUnavailable)
            throw [Microsoft.PowerShell.Commands.HttpResponseException]::new('Synthetic HTTP failure.', $response)
        }
        default { throw [System.InvalidOperationException]::new('Unexpected probe failure.') }
    }
}
function Start-Sleep { param($Seconds) }

$current = [System.Diagnostics.Process]::GetCurrentProcess()
try {
    foreach ($case in @(
        @{ Actions = @('network', 'network', 'network'); Calls = 3 },
        @{ Actions = @('timeout', 'timeout', 'timeout'); Calls = 3 },
        @{ Actions = @('http', 'http', 'http'); Calls = 3 },
        @{ Actions = @('unhealthy', 'unhealthy', 'unhealthy'); Calls = 3 },
        @{ Actions = @('network', 'network', 'ok', 'network', 'network', 'network'); Calls = 6 }
    )) {
        $script:actions = $case.Actions
        $script:calls = 0
        $failed = $false
        try {
            Wait-PublicTunnel -Process $current -Url 'https://synthetic.example' `
                -Headers @{ Authorization = 'Bearer synthetic-test-token' }
        } catch {
            if ($_.Exception.Message -notlike 'Public tunnel failed three consecutive health checks.*') { throw }
            $failed = $true
        }
        if (!$failed -or $script:calls -ne $case.Calls -or $current.HasExited) {
            throw 'Tunnel recovery failed to count consecutive failures while its process remained alive.'
        }
    }
    $script:actions = @('unexpected')
    $script:calls = 0
    try {
        Wait-PublicTunnel -Process $current -Url 'https://synthetic.example' `
            -Headers @{ Authorization = 'Bearer synthetic-test-token' }
        throw 'Unexpected probe errors must not be hidden.'
    } catch [System.InvalidOperationException] {
        if ($_.Exception.Message -ne 'Unexpected probe failure.' -or $script:calls -ne 1) { throw }
    }
    Write-Output 'Tunnel health recovery scenarios passed.'
} finally {
    $current.Dispose()
}
