/* Visit counts (Google Analytics through Firebase). Not counted while previewing on your own computer. */
const tag = document.getElementById('fb-config');
if (tag && !/^(localhost|127\.|\[::1\])/.test(location.hostname)) {
  const config = JSON.parse(tag.textContent);
  if (config.measurementId) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', config.measurementId);
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(config.measurementId);
    document.head.appendChild(s);
  }
}
