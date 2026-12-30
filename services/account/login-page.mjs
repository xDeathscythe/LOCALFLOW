import { signInArt } from './sign-in-art.mjs';
const escape = text => String(text).replace(/[&<>"']/g, value => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[value]));

export function loginPage({ publishableKey, requestId, origin, nonce, calendarEnabled = false }) {
  const domain = Buffer.from(publishableKey.split('_').slice(2).join('_'), 'base64').toString().replace(/\$$/, '');
  if (!/^[a-zA-Z0-9.-]+$/.test(domain)) throw new Error('Invalid Clerk publishable key.');
  const returnUrl = `${origin}/connect?request=${encodeURIComponent(requestId)}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect LocalFlow</title>
  <style nonce="${nonce}">
    *{box-sizing:border-box}body{font:15px/1.5 system-ui;margin:0;background:#eaf0f2;color:#1c2436;display:grid;place-items:center;min-height:100dvh;padding:16px}
    main{width:min(460px,100%);min-width:0;overflow:hidden;border:1px solid #101d2814;border-radius:20px;background:white;box-shadow:0 24px 68px #1c243618}
    main>svg{display:block;width:100%}.connectBody{padding:22px clamp(14px,4vw,28px)}h1{font-size:24px;letter-spacing:-.7px;margin:0}p{margin:10px 0;color:#495a62}
    #signin{display:grid;justify-items:center}button{font:inherit;padding:10px 16px;border-radius:9px;border:0;cursor:pointer;background:#e6ecef;color:inherit}
    #continue{background:#305dba;color:#fff;margin:4px 6px 4px 0}#error{color:#ac243f}#error:empty,#account:empty{display:none}
  </style>
  <script nonce="${nonce}" defer crossorigin="anonymous" src="https://${domain}/npm/@clerk/ui@1/dist/ui.browser.js"></script>
  <script nonce="${nonce}" defer crossorigin="anonymous" data-clerk-publishable-key="${escape(publishableKey)}" src="https://${domain}/npm/@clerk/clerk-js@6/dist/clerk.browser.js"></script></head>
  <body><main>${signInArt}<div class="connectBody"><h1>Connect LocalFlow</h1><p>Sign in to connect this device. Your notes and recordings stay on this computer unless you enable sync.</p><div id="signin"></div><p id="account"></p><p><label><input id="calendar" type="checkbox" ${calendarEnabled ? 'checked' : 'disabled'}> Include meeting calendar</label></p>${calendarEnabled ? '' : '<p>Calendar access is not configured on this service yet. You can connect your profile now.</p>'}<button id="continue" hidden>Connect this device</button><button id="switch" hidden>Use another account</button><p id="error" role="alert"></p></div></main>
  <script nonce="${nonce}">
  window.addEventListener('load', async () => {
    const error = document.querySelector('#error'), button = document.querySelector('#continue'), swap = document.querySelector('#switch');
    const redirectUrl = ${JSON.stringify(returnUrl)};
    try {
      await Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor }, localization: { signIn: { start: { title: 'Sign in to LocalFlow' } }, signUp: { start: { title: 'Create your LocalFlow profile' } } } });
      const signed = () => {
        if (!Clerk.session) return;
        document.querySelector('#signin').hidden = true;
        document.querySelector('#account').textContent = Clerk.user?.primaryEmailAddress?.emailAddress || 'Signed in';
        button.hidden = false; swap.hidden = false;
      };
      Clerk.addListener(signed);
      if (Clerk.session) signed();
      else Clerk.mountSignIn(document.querySelector('#signin'), { forceRedirectUrl: redirectUrl, signUpForceRedirectUrl: redirectUrl });
      swap.onclick = () => Clerk.signOut({ redirectUrl });
      button.onclick = async () => {
        button.disabled = true; error.textContent = '';
        try {
          const additionalScopes = ['https://www.googleapis.com/auth/calendar.events.readonly', 'https://www.googleapis.com/auth/calendar.calendarlist.readonly'];
          const account = Clerk.user.externalAccounts.find(item => item.provider === 'google');
          const approved = new Set((account?.approvedScopes || '').split(' '));
          if (${JSON.stringify(calendarEnabled)} && document.querySelector('#calendar').checked && additionalScopes.some(scope => !approved.has(scope))) {
            const linked = account ? await account.reauthorize({ additionalScopes, redirectUrl }) : await Clerk.user.createExternalAccount({ strategy: 'oauth_google', additionalScopes, redirectUrl });
            const verification = linked.verification?.externalVerificationRedirectURL;
            if (!verification) throw new Error('Google did not return an authorization address. You can continue without calendar by clearing its checkbox.');
            location.assign(verification.href); return;
          }
          const response = await fetch('/v1/login/complete', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await Clerk.session.getToken() }, body: JSON.stringify({ requestId: ${JSON.stringify(requestId)} }) });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error);
          location.assign(result.redirectUri);
        } catch (failure) { error.textContent = failure.message; button.disabled = false; }
      };
    } catch { error.textContent = 'Sign-in could not load. Please retry from LocalFlow.'; }
  });</script></body></html>`;
}
