// -----------------------------------------------------------------------------
// Entry point of the Gladys external integration "M-Bus filaire".
//
// SDK wiring only: the protocol lives in src/mbus.js, the devices in
// src/meters.js. Handlers are registered BEFORE connect(). The SDK reads
// GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN and GLADYS_INTEGRATION_SELECTOR
// from the environment.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { normalizeConfig, parseAddresses } from './src/config.js';
import { createPoller, scanMeters } from './src/meters.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { WIDGETS, refreshWidgets } from './src/widgets.js';
import { t } from './src/i18n.js';

const gladys = new GladysIntegration();

// Current configuration (hot-reloaded via onConfigUpdated).
let config = normalizeConfig();

const onChange = () => refreshWidgets(gladys);

async function publishDiscovered() {
  if (!config.host) {
    logger.warn('No M-Bus gateway host configured: nothing to scan');
    return { devices: [], failed: [] };
  }
  const result = await scanMeters(gladys, config);
  await gladys.publishDiscoveredDevices(result.devices);
  return result;
}

// --- Discovery: Gladys asks for the list of devices --------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> scanning the configured addresses');
  await publishDiscovered();
});

// --- Polling: Gladys asks to refresh a meter ---------------------------------
const pollMeter = createPoller();
gladys.onPoll(async (device) => {
  if (!(await pollMeter(gladys, device, config, onChange))) {
    logger.debug(`onPoll skipped (not due) for ${device.external_id}`);
  }
});

// --- Manifest action: test the gateway from the Configuration screen ---------
gladys.onAction('test_connection', async () => {
  if (!config.host) {
    throw new Error('No M-Bus gateway host configured');
  }
  const total = parseAddresses(config.addresses).length;
  const { devices, failed } = await scanMeters(gladys, config);
  return t(
    `${devices.length} of ${total} meter(s) answered${failed.length ? ` (no answer at: ${failed.join(', ')})` : ''}.`,
    `${devices.length} compteur(s) sur ${total} ont répondu${failed.length ? ` (sans réponse : ${failed.join(', ')})` : ''}.`,
    `${devices.length} von ${total} Zähler haben geantwortet${failed.length ? ` (keine Antwort: ${failed.join(', ')})` : ''}.`,
    `${devices.length} de ${total} contador(es) respondieron${failed.length ? ` (sin respuesta: ${failed.join(', ')})` : ''}.`,
  );
});

// --- Scene actions -----------------------------------------------------------
// Scene TRIGGERS need no handler: src/meters.js fires them with publishSceneEvent.
for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(actionKey, (fields) => handler(gladys, { fields, config, onChange }));
}

// --- Dashboard widgets -------------------------------------------------------
for (const [widgetKey, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(widgetKey, (request) => widget.get(gladys, { ...request, config }));
  if (typeof widget.action === 'function') {
    gladys.onWidgetAction(widgetKey, (actionKey, params, { settings }) =>
      widget.action(gladys, { actionKey, params, settings, config, onChange }),
    );
  }
}

// --- Configuration updated by the user ---------------------------------------
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  config = normalizeConfig(newConfig);
  await publishDiscovered().catch((err) => logger.error('Scan failed', err));
  refreshWidgets(gladys);
});

// --- Connection lifecycle ----------------------------------------------------
gladys.on('connected', async () => {
  try {
    config = normalizeConfig(await gladys.getConfig());
    refreshWidgets(gladys);
    // Reachability of the gateway is reported by the polls: the integration
    // itself is connected to Gladys.
    await gladys.setConnectionStatus(true);
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
    await gladys
      .setConnectionStatus(false, {
        en: 'Initialization failed, check the integration logs.',
        fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
        de: 'Initialisierung fehlgeschlagen, siehe Logs der Integration.',
        es: 'La inicialización falló, consulte los registros de la integración.',
      })
      .catch(() => {});
  }
});

// --- Graceful shutdown -------------------------------------------------------
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
});

logger.info('Starting the M-Bus filaire integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
