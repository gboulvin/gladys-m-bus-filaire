// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`), keyed like the manifest. Scene
// TRIGGERS are fired by src/meters.js (meter_offline, meter_online).
//
// Rules: handlers receive RESOLVED fields and return the declared outputs;
// throwing fails this action only; never fire a scene event as a consequence of
// a received action, or a scene bound to it would loop.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { refreshMeters } from './meters.js';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTIONS = {
  // Read one meter (or all of them when no device is chosen) right now.
  async refresh_meters(gladys, { fields, config, onChange }) {
    logger.info(`Scene action refresh_meters <- ${fields.device || 'all meters'}`);
    const { refreshed, failed } = await refreshMeters(gladys, config, fields.device, onChange);
    return { refreshed, failed };
  },
};
