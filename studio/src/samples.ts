/**
 * Sample data (the views' fixtures) is for the browser preview and the tests. The extension build
 * sets `__CAI_SAMPLES__` to false, so every `SAMPLES ? fixture : …` branch and the fixture modules
 * drop out of the production bundle. Without samples a view shows a loading, empty or "caid is not
 * running" state instead of invented data.
 */
declare const __CAI_SAMPLES__: boolean;

export const SAMPLES: boolean = __CAI_SAMPLES__;

/** What a view says when caid is down and the build has no sample to show. */
export const CAID_DOWN_DETAIL = "caid is not running. Start it from the CAI item in the status bar, then retry.";
