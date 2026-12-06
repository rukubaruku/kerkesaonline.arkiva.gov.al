// Tema vendoset para vizatimit të parë, që faqja të mos pulsojë e bardhë në temën e errët.
// Skedar i veçantë (jo inline), sepse CSP lejon vetëm skripte nga vetë faqja.
(function () {
  var t = null;
  try {
    t = localStorage.getItem('tema');
  } catch (e) {}
  if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
})();
