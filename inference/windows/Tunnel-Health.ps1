function Wait-PublicTunnel {
    param(
        [Parameter(Mandatory)][System.Diagnostics.Process]$Process,
        [Parameter(Mandatory)][string]$Url,
        [Parameter(Mandatory)][hashtable]$Headers
    )
    $failures = 0
    while (!$Process.HasExited) {
        $reason = 'unhealthy_response'
        try {
            $health = Invoke-RestMethod ($Url + '/healthz') -Headers $Headers `
                -TimeoutSec 5 -MaximumRedirection 0 -ErrorAction Stop
            if ($health.status -eq 'ok') { $reason = $null }
        } catch [Microsoft.PowerShell.Commands.HttpResponseException] {
            $reason = 'http_' + [int]$_.Exception.Response.StatusCode
        } catch [System.Net.Http.HttpRequestException] {
            $reason = 'connection_failed'
        } catch [System.Threading.Tasks.TaskCanceledException] {
            $reason = 'timeout'
        }
        if ($reason) {
            $failures++
            Write-Warning "Public tunnel health failed ($failures/3): $reason."
            if ($failures -ge 3) {
                throw 'Public tunnel failed three consecutive health checks. Recovery must recreate it and update the Worker route.'
            }
        } else {
            $failures = 0
        }
        Start-Sleep -Seconds 15
    }
    throw "Tunnel exited with status $($Process.ExitCode)."
}
