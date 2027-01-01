const currentVersion = "1.12.12-offline";

global.TEST = false;

module.exports = {

    getCurrentVersion: () => {
        return currentVersion;
    },

    checkForUpdates: async () => {
        const version = document.getElementById('version');
        if (version) {
            version.innerText = ": v" + currentVersion;
        }

        const checkButton = document.getElementById('checkForUpdatesSubmit');
        if (checkButton) {
            checkButton.addEventListener("click", () => {
                Dialog.info("Automatic updates are disabled in this offline build. Download the latest portable ZIP to update.");
            });
        }
    }
}
