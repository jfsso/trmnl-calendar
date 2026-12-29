/** One { text } or { error } per url. An error never holds the url: calendar links are secrets. */
export function fetchFeeds(urls, timeout) {
  return Promise.all(urls.map(async (url) => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { accept: 'text/calendar, */*' } });
      if (!response.ok) return { error: `HTTP ${response.status}` };
      return { text: await response.text() };
    } catch (error) {
      return { error: error.name === 'TimeoutError' ? 'timed out' : 'could not be reached' };
    }
  }));
}
