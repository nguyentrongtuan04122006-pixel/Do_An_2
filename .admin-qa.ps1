$ErrorActionPreference = 'Stop'
$qaDirectory = Join-Path $env:TEMP ('novamall-admin-qa-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $qaDirectory | Out-Null
$browserArgs = @('--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=9347', ('--user-data-dir="' + (Join-Path $qaDirectory 'profile') + '"'), 'about:blank')
$browser = Start-Process -FilePath 'C:\Program Files\Google\Chrome\Application\chrome.exe' -ArgumentList $browserArgs -WindowStyle Hidden -PassThru
$socket = $null
$script:sequence = 0
$script:runtimeErrors = @()
$checks = [System.Collections.Generic.List[string]]::new()
function Cdp([string]$method, $parameters = @{}) {
  $script:sequence++
  $id = $script:sequence
  $payload = @{ id = $id; method = $method; params = $parameters } | ConvertTo-Json -Depth 30 -Compress
  $bytes = [Text.Encoding]::UTF8.GetBytes($payload)
  $socket.SendAsync([ArraySegment[byte]]::new($bytes), [Net.WebSockets.WebSocketMessageType]::Text, $true, [Threading.CancellationToken]::None).GetAwaiter().GetResult()
  do {
    $builder = [Text.StringBuilder]::new()
    do {
      $buffer = [byte[]]::new(65536)
      $cancel = [Threading.CancellationTokenSource]::new(15000)
      try { $part = $socket.ReceiveAsync([ArraySegment[byte]]::new($buffer), $cancel.Token).GetAwaiter().GetResult() } finally { $cancel.Dispose() }
      [void]$builder.Append([Text.Encoding]::UTF8.GetString($buffer, 0, $part.Count))
    } until ($part.EndOfMessage)
    $message = $builder.ToString() | ConvertFrom-Json
    if ($message.method -eq 'Runtime.exceptionThrown') { $script:runtimeErrors += ($message.params.exceptionDetails | ConvertTo-Json -Compress -Depth 8) }
  } until ($message.id -eq $id)
  if ($message.error) { throw ($message.error | ConvertTo-Json -Compress) }
  return $message.result
}
function Evaluate([string]$expression) {
  $result = Cdp 'Runtime.evaluate' @{ expression = $expression; returnByValue = $true; awaitPromise = $true }
  if ($result.exceptionDetails) { throw ($result.exceptionDetails | ConvertTo-Json -Depth 8 -Compress) }
  return $result.result.value
}
function Check([string]$name, [string]$expression) {
  if (!(Evaluate ('Boolean(' + $expression + ')'))) { throw ('FAILED: ' + $name) }
  $checks.Add($name)
}
$baseUrl = ([uri]((Join-Path $PSScriptRoot 'html') + '\')).AbsoluteUri
function Navigate([string]$page, [string]$expected = $page) {
  [void](Cdp 'Page.navigate' @{ url = $baseUrl + $page })
  for ($attempt = 0; $attempt -lt 50; $attempt++) {
    Start-Sleep -Milliseconds 100
    try {
      $ready = Evaluate ('location.pathname.endsWith(' + (ConvertTo-Json $expected -Compress) + ') && document.readyState === "complete"')
      if ($ready) { return }
    } catch { }
  }
  throw ('Page did not become ready: ' + $expected)
}
function Capture([string]$filename) {
  $screenshot = Cdp 'Page.captureScreenshot' @{ format = 'png'; captureBeyondViewport = $true }
  [IO.File]::WriteAllBytes((Join-Path $qaDirectory $filename), [Convert]::FromBase64String($screenshot.data))
}
try {
  for ($attempt = 0; $attempt -lt 8; $attempt++) {
    try { $targets = Invoke-RestMethod -Uri 'http://127.0.0.1:9347/json/list' -TimeoutSec 2; break } catch { Start-Sleep -Milliseconds 200 }
  }
  $target = $targets | Where-Object type -eq 'page' | Select-Object -First 1
  if (!$target) { throw 'Chrome debugging endpoint unavailable' }
  $socket = [Net.WebSockets.ClientWebSocket]::new()
  $socket.ConnectAsync([uri]$target.webSocketDebuggerUrl, [Threading.CancellationToken]::None).GetAwaiter().GetResult()
  [void](Cdp 'Page.enable')
  [void](Cdp 'Runtime.enable')
  [void](Cdp 'Emulation.setDeviceMetricsOverride' @{ width = 1440; height = 1000; deviceScaleFactor = 1; mobile = $false })
  Navigate 'admin_accounts.html' 'admin_login.html'
  Check 'Protected page redirects to login' '!!document.querySelector("#adminLoginForm")'
  [void](Evaluate 'document.querySelector("#adminLoginForm").requestSubmit()')
  Check 'Empty login shows accessible error' '!document.querySelector("#loginError").hidden && document.querySelector("#adminAccount").getAttribute("aria-invalid") === "true"'
  [void](Evaluate 'document.querySelector("#adminAccount").value="admin"; document.querySelector("#adminPassword").value="wrong"; document.querySelector("#adminLoginForm").requestSubmit()')
  Check 'Wrong password rejected' '!document.querySelector("#loginError").hidden && !NovaAdminAuth.getSession()'
  [void](Evaluate 'document.querySelector("#togglePassword").click()')
  Check 'Password reveal works' 'document.querySelector("#adminPassword").type === "text"'
  [void](Evaluate 'document.querySelector("#togglePassword").click(); document.querySelector("#fillDemo").click()')
  Capture 'login-desktop.png'
  [void](Evaluate 'document.querySelector("#adminLoginForm").requestSubmit()')
  Start-Sleep -Milliseconds 600
  Check 'Correct credentials enter dashboard' 'location.pathname.endsWith("admin_home.html") && !!NovaAdminAuth.getSession()'
  Check 'Shared sidebar has all six modules' 'document.querySelectorAll(".admin-nav a").length === 6 && document.querySelector("[aria-current=page]").getAttribute("href") === "admin_home.html"'
  Capture 'home-desktop.png'
  Navigate 'admin_accounts.html'
  Check 'Account dataset loaded' 'document.querySelectorAll("tbody tr[data-search]:not([hidden])").length === 10'
  [void](Evaluate 'document.querySelector("[data-filter-role=seller]").click()')
  Check 'Seller tab filters correctly' 'document.querySelectorAll("tbody tr[data-search]:not([hidden])").length === 4'
  [void](Evaluate 'document.querySelector("[data-filter-role=buyer]").click()')
  Check 'Buyer tab filters correctly' 'document.querySelectorAll("tbody tr[data-search]:not([hidden])").length === 6'
  [void](Evaluate 'document.querySelector("[data-filter-role=all]").click(); const search = document.querySelector("[data-table-search]"); search.value="nguyen minh anh"; search.dispatchEvent(new Event("input"))')
  Check 'Vietnamese search works without accents' 'document.querySelectorAll("tbody tr[data-search]:not([hidden])").length === 1'
  [void](Evaluate 'document.querySelector("[data-table-search]").value="no-such-user"; document.querySelector("[data-table-search]").dispatchEvent(new Event("input"))')
  Check 'No results shows empty state' '!document.querySelector(".empty-cell").parentElement.hidden && document.querySelector("[data-result-count]").textContent === "0"'
  [void](Evaluate 'document.querySelector("[data-table-search]").value=""; document.querySelector("[data-table-search]").dispatchEvent(new Event("input")); document.querySelector("[data-detail]").click()')
  Check 'Details dialog opens' 'document.querySelector("dialog").open && document.querySelector(".detail-list").textContent.includes("NM0001")'
  [void](Evaluate 'document.querySelector("dialog").close()')
  [void](Evaluate 'document.querySelector("[data-preview^=create]").click()')
  Check 'Form preview opens' 'document.querySelector("dialog").open && document.querySelectorAll(".preview-field").length === 3'
  [void](Evaluate 'document.querySelector("dialog").close()')
  Capture 'accounts-desktop.png'
  Navigate 'admin_shops.html'
  [void](Evaluate 'document.querySelector("[data-filter-status=pending]").click()')
  Check 'Shop approval banner filters waiting shops' 'document.querySelectorAll("tbody tr[data-search]:not([hidden])").length === 2'
  [void](Evaluate 'document.querySelector(".tabs [data-filter-status]").click(); document.querySelector("[data-table-category]").value="electronics"; document.querySelector("[data-table-category]").dispatchEvent(new Event("change"))')
  Check 'Shop category filter works' 'document.querySelectorAll("tbody tr[data-search]:not([hidden])").length === 2'
  Check 'Shop revenue cells preserve table layout' 'getComputedStyle(document.querySelector("td.cell-title")).display === "table-cell"'
  Navigate 'admin_promotions.html'
  [void](Evaluate 'document.querySelector("[data-filter-status=active]").click()')
  Check 'Promotion status filter works' 'document.querySelectorAll("tbody tr[data-search]:not([hidden])").length === 4'
  Check 'Promotion progress bars are visible' 'document.querySelector(".progress-fill").getBoundingClientRect().width > 0'
  Capture 'promotions-desktop.png'
  Navigate 'admin_categories.html'
  [void](Evaluate 'document.querySelector("[data-filter-status=inactive]").click()')
  Check 'Category visibility filter works' 'document.querySelectorAll("tbody tr[data-search]:not([hidden])").length === 1'
  Navigate 'admin_reports.html'
  Check 'Charts and report table display' '!!document.querySelector(".chart-svg") && document.querySelectorAll("tbody tr").length === 5'
  [void](Cdp 'Browser.setDownloadBehavior' @{ behavior = 'allow'; downloadPath = $qaDirectory })
  [void](Evaluate 'document.querySelector("[data-export]").click()')
  Start-Sleep -Milliseconds 300
  Check 'CSV export shows completion notice' '!document.querySelector("#adminToast").hidden'
  Capture 'reports-desktop.png'
  [void](Cdp 'Emulation.setDeviceMetricsOverride' @{ width = 390; height = 844; deviceScaleFactor = 1; mobile = $true })
  foreach ($page in @('admin_home.html','admin_accounts.html','admin_shops.html','admin_promotions.html','admin_categories.html','admin_reports.html')) {
    Navigate $page
    Check ($page + ' mobile has no viewport overflow') 'document.documentElement.scrollWidth <= window.innerWidth'
    Check ($page + ' mobile menu hidden from tab focus') 'document.querySelector("#adminSidebar").inert'
  }
  Navigate 'admin_home.html'
  [void](Evaluate 'document.querySelector("#adminMenuToggle").click()')
  Check 'Mobile navigation opens' '!document.querySelector("#sidebarOverlay").hidden && !document.querySelector("#adminSidebar").inert && document.querySelector("#adminMenuToggle").getAttribute("aria-expanded") === "true"'
  [void](Evaluate 'document.querySelector("#sidebarOverlay").click()')
  Check 'Mobile navigation closes' 'document.querySelector("#sidebarOverlay").hidden && document.querySelector("#adminSidebar").inert'
  Capture 'home-mobile.png'
  [void](Evaluate 'NovaAdminAuth.logout()')
  Start-Sleep -Milliseconds 400
  Check 'Logout clears session and returns to login' 'location.pathname.endsWith("admin_login.html") && !NovaAdminAuth.getSession()'
  Check 'Login mobile has no viewport overflow' 'document.documentElement.scrollWidth <= window.innerWidth'
  Capture 'login-mobile.png'
  Check 'Remembered login uses localStorage' 'NovaAdminAuth.login("admin", "Admin@123", true).ok && !!localStorage.getItem("novamall.admin.session.v1") && !sessionStorage.getItem("novamall.admin.session.v1")'
  Check 'Malformed stored session rejected' 'localStorage.setItem("novamall.admin.session.v1", String.fromCharCode(123) + "broken"); NovaAdminAuth.getSession() === null'
  Check 'Expired stored session rejected' 'localStorage.setItem("novamall.admin.session.v1", JSON.stringify({version:1,role:"admin",email:"admin@novamall.vn",name:"Admin",expiresAt:1})); NovaAdminAuth.getSession() === null'
  if ($script:runtimeErrors.Count) { throw ('Runtime errors: ' + ($script:runtimeErrors -join '; ')) }
  $checks | ForEach-Object { Write-Output ('PASS ' + $_) }
  Write-Output ('Screenshots and CSV: ' + $qaDirectory)
  Write-Output ('TOTAL PASSED: ' + $checks.Count)
} finally {
  if ($socket -and $socket.State -eq [Net.WebSockets.WebSocketState]::Open) {
    try { [void](Cdp 'Browser.close') } catch { }
    $socket.Dispose()
  }
}
