import { fetchFeeds } from './fetch.js';
import { buildModel, fitTo } from './model.js';
import { settingsFromTrmnl } from './settings.js';

const FETCH_TIMEOUT = 3500; // TRMNL stops a transform after 5 seconds
const MAX_BYTES = 90000; //    and refuses merge variables over 100 kB

export async function run(input) {
  const trmnl = input?.trmnl ?? {};
  const settings = settingsFromTrmnl(trmnl);
  if (settings.urls.length === 0) {
    return { title: settings.title, calendar: [], failed: true, notice: 'Add your calendar ICS URL in the plugin settings.' };
  }

  let model;
  try {
    model = buildModel(await fetchFeeds(settings.urls, FETCH_TIMEOUT), settings);
  } catch (error) {
    return { title: settings.title, calendar: [], failed: true, notice: error.message };
  }

  // A calendar host that is down for a moment should not blank the wall.
  const previous = trmnl.previous_merge_variables;
  if (model.failed && previous?.calendar?.length > 0) {
    return { ...previous, notice: model.notice };
  }
  return fitTo(MAX_BYTES, model).model;
}
