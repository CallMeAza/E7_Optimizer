const currentVersion = "1.12.12";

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
                Dialog.info("Automatic updates are disabled in this portable build. Download the latest ZIP to update.");
            });
        }
    }
}
