// Firebase config for Android push. Kept out of the public repo: EAS builds get
// it from the GOOGLE_SERVICES_JSON file variable, local builds from the file.
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json",
  },
});
