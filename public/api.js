async function api(url, method = 'GET', body) {
  const res = await fetch('/api' + url, { method, headers: { 'Content\u002DType': 'application/json', Authorization: 'Bearer ' + (localStorage.token || '') }, body: body && JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401 && localStorage.token) { localStorage.clear(); location.reload() }
    throw new Error(data.error || `Request failed (${res.status})`)
  }
  return data
}
