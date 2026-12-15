import 'dotenv/config';

const SASPAY_API_BASE = 'https://api.saspay.me/api/v1';

async function main() {
  const apiKey = (process.env.SASPAY_API_KEY || process.env.PAYMENT_SECRET_KEY || '').trim();
  const webhookSecret = (process.env.SASPAY_WEBHOOK_SECRET || '').trim();
  const appUrl = (process.env.APP_URL || '').trim();

  console.log('=== Vérification de la configuration SasPay Mobile Money ===');
  console.log(
    `- SASPAY_API_KEY : ${
      apiKey
        ? apiKey.startsWith('sk_test_')
          ? 'configurée (mode test sk_test_...)'
          : apiKey.startsWith('sk_live_')
          ? 'configurée (mode production sk_live_...)'
          : 'configurée (préfixe inhabituel — attendu sk_test_ ou sk_live_)'
        : 'NON CONFIGURÉE'
    }`
  );
  console.log(`- SASPAY_WEBHOOK_SECRET : ${webhookSecret ? 'configuré' : 'NON CONFIGURÉ'}`);
  console.log(`- APP_URL : ${appUrl || 'NON CONFIGURÉ'}`);

  try {
    const countriesRes = await fetch(`${SASPAY_API_BASE}/countries/`, {
      headers: { Accept: 'application/json' },
    });
    console.log(`- GET ${SASPAY_API_BASE}/countries/ : HTTP ${countriesRes.status}`);
  } catch (err) {
    console.error(
      `- Erreur réseau sur /countries/ : ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (apiKey) {
    try {
      const ratesRes = await fetch(`${SASPAY_API_BASE}/pricing/my-rates/`, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
      });
      console.log(`- GET ${SASPAY_API_BASE}/pricing/my-rates/ : HTTP ${ratesRes.status}`);
      if (ratesRes.status === 401) {
        console.error('  -> Clé API refusée (401). Vérifiez SASPAY_API_KEY.');
        process.exitCode = 1;
      }
    } catch (err) {
      console.error(
        `- Erreur réseau sur /pricing/my-rates/ : ${err instanceof Error ? err.message : String(err)}`
      );
      process.exitCode = 1;
    }
  } else {
    console.log('- /pricing/my-rates/ ignoré (définissez SASPAY_API_KEY pour vérifier les réseaux Mobile Money).');
  }
}

void main();
