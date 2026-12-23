# Serves the site at http://localhost:4000 and reloads the browser after changes.
# Jekyll only reads _config.yml at startup, so the server restarts when that file changes.
# Extra arguments are passed to "jekyll serve", e.g. ./start.ps1 --port 4001
$config = Join-Path $PSScriptRoot '_config.yml'
$arguments = @('-S', 'bundle', 'exec', 'jekyll', 'serve', '--livereload') + $args

do {
    $started = (Get-Item $config).LastWriteTimeUtc
    $restart = $false
    $server = Start-Process ruby -ArgumentList $arguments -WorkingDirectory $PSScriptRoot -NoNewWindow -PassThru
    try {
        while (-not $restart -and -not $server.HasExited) {
            Start-Sleep -Milliseconds 500
            $restart = (Get-Item $config).LastWriteTimeUtc -ne $started
        }
    }
    finally {
        # Also runs on Ctrl+C, so the server never stays behind holding the port
        if (-not $server.HasExited) {
            taskkill /T /F /PID $server.Id | Out-Null
            $server.WaitForExit()
        }
    }
    if ($restart) { Write-Host "`n_config.yml changed, restarting the server..." }
} while ($restart)
