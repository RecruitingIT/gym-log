// Applied exclusively to the APK's generated HTML, leaving the source PWA unchanged.
export function isolateDevBundle(html) {
  function patch(from,to) {
    if (!html.includes(from)) throw Error('Dev isolation patch not found: '+from);
    html=html.replace(from,to);
  }
  patch('<title>Gym Log</title>','<title>Gym Log Dev</title>');
  patch('<script src="supabase.js"></script>',
    '<meta http-equiv="Content-Security-Policy" content="connect-src \'self\'; img-src \'self\' data: blob:; frame-src \'none\'; object-src \'none\'; form-action \'none\'">');
  // No real account, endpoint or API key in packaged assets.
  const endpoint=/var SB_URL='[^']+', SB_KEY='[^']+';/;
  if(!endpoint.test(html))throw Error('Missing backend configuration');
  html=html.replace(endpoint,"var SB_URL='https://disabled.invalid', SB_KEY='';");
  patch("switchProfile('guest',true);fin();","switchProfile('dev-local',false);fin();");
  patch("function cloudCard(card){","function cloudCard(card){\n  card.appendChild(h('div',{class:'note',text:'DEV — Local test profile. Workouts and settings stay on this device. Cloud sign-in and sync are disabled.'}));return;");
  patch("function showRestAd(){","function showRestAd(){\n  return; // No live ads in Dev.");
  patch("var showAd=ready&&tab!=='home'&&!document.body.classList.contains('rest-timer-visible');","var showAd=false; // No live ads in Dev.");
  patch("if(!feedbackRating||feedbackSending)return;","if(!feedbackRating||feedbackSending)return;\n    feedbackStatus='DEV: feedback not sent.';status.textContent=feedbackStatus;return;");
  patch("text:'Log in',\n          'aria-label':'Log in'","text:'DEV • Local test',\n          'aria-label':'Development local test profile'");
  return html;
}
