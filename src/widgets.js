// -----------------------------------------------------------------------------
// Dashboard widget `meters_status` (manifest `widgets`): the live main value of
// each meter, its connection state and a refresh button.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { listMeters, getStatus, refreshMeters } from './meters.js';
import { t } from './i18n.js';

const logger = createLogger({ name: 'widgets' });

export const METERS_STATUS_WIDGET = 'meters_status';
const ACTIONS = { REFRESH: 'refresh' };

// At most 6 tiles and 10 status rows fit the widget budget.
const MAX_METERS = 6;
// The value shown for a meter, in order of preference.
const MAIN_QUANTITIES = ['energy', 'volume', 'power', 'flow'];

function mainFeature(device) {
  for (const quantity of MAIN_QUANTITIES) {
    const feature = device.features?.find((f) => f.external_id.endsWith(`:${quantity}`));
    if (feature) return feature;
  }
  return device.features?.[0];
}

const STATUS = {
  online: { value: t('Online', 'En ligne', 'Online', 'En línea'), color: WIDGET_COLORS.SUCCESS },
  offline: {
    value: t('Offline', 'Hors ligne', 'Offline', 'Sin conexión'),
    color: WIDGET_COLORS.DANGER,
  },
  unknown: {
    value: t('Not read yet', 'Pas encore lu', 'Noch nicht gelesen', 'Aún sin leer'),
    color: WIDGET_COLORS.NEUTRAL,
  },
};

function statusOf(device) {
  const status = getStatus(device.external_id);
  if (!status) return STATUS.unknown;
  return status.online ? STATUS.online : STATUS.offline;
}

export const WIDGETS = {
  [METERS_STATUS_WIDGET]: {
    async get(gladys) {
      logger.debug(`onWidgetGet <- ${METERS_STATUS_WIDGET}`);
      const meters = listMeters(gladys).slice(0, MAX_METERS);
      if (meters.length === 0) {
        return {
          ttl_seconds: 300,
          components: [
            {
              type: 'text',
              text: t(
                'No meter yet: configure the gateway and add your meters in Gladys.',
                'Aucun compteur : configurez la passerelle et ajoutez vos compteurs dans Gladys.',
                'Noch kein Zähler: Gateway konfigurieren und Zähler in Gladys hinzufügen.',
                'Ningún contador: configure la pasarela y añada sus contadores en Gladys.',
              ),
              variant: 'body',
            },
          ],
        };
      }
      const tiles = meters
        .map((device) => ({ device, feature: mainFeature(device) }))
        .filter(({ feature }) => feature)
        .slice(0, 4)
        .map(({ device, feature }) => ({
          type: 'value',
          label: (device.name ?? 'M-Bus').slice(0, 24),
          icon: 'activity',
          device_feature: feature.external_id,
        }));
      return {
        // Online/offline changes are nudged by the poller: the TTL is a safety net.
        ttl_seconds: 300,
        components: [
          ...tiles,
          {
            type: 'status',
            items: meters.map((device) => ({
              label: (device.name ?? 'M-Bus').slice(0, 40),
              icon: 'zap',
              ...statusOf(device),
            })),
          },
          {
            type: 'button',
            label: t(
              'Refresh the meters',
              'Relire les compteurs',
              'Zähler neu lesen',
              'Releer los contadores',
            ),
            icon: 'refresh-cw',
            style: 'secondary',
            action: { key: ACTIONS.REFRESH },
          },
        ],
      };
    },

    async action(gladys, { actionKey, config, onChange }) {
      logger.info(`onWidgetAction <- ${METERS_STATUS_WIDGET}.${actionKey}`);
      if (actionKey !== ACTIONS.REFRESH) throw new Error(`Unknown widget action: ${actionKey}`);
      const { refreshed, failed } = await refreshMeters(gladys, config, undefined, onChange);
      return t(
        `${refreshed} meter(s) read, ${failed} failed.`,
        `${refreshed} compteur(s) lu(s), ${failed} en échec.`,
        `${refreshed} Zähler gelesen, ${failed} fehlgeschlagen.`,
        `${refreshed} contador(es) leído(s), ${failed} con error.`,
      );
    },
  },
};

/** Ask the core to re-pull every widget now instead of waiting for the TTL. */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
