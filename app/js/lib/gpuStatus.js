let refreshTimer = null;
let refreshSequence = 0;

function render(status) {
    const button = document.getElementById('gpuStatusButton');
    const dot = document.getElementById('gpuStatusDot');
    if (!button || !dot) {
        return;
    }

    const ready = !!(status && status.ready);
    dot.classList.toggle('gpu-ready', ready);
    button.classList.toggle('gpu-ready', ready);
    button.setAttribute('aria-pressed', status && status.enabled ? 'true' : 'false');

    let tooltip;
    if (ready) {
        tooltip = 'GPU acceleration ready';
        if (status.device) {
            tooltip += '\nDevice: ' + status.device;
        }
        const threshold = Number(status.minPermutations || 20000000).toLocaleString('en-US');
        tooltip += '\nUsed for searches with at least ' + threshold + ' gear combinations.';
        if (status.hasOptimizationRun) {
            tooltip += '\nLast search: ' + (status.lastOptimizationUsedGpu ? 'GPU' : 'CPU');
        }
    } else if (status && status.detecting) {
        tooltip = 'GPU\nDetecting OpenCL GPU...';
    } else if (status && !status.enabled) {
        tooltip = 'GPU\nDisabled in Settings';
    } else {
        tooltip = 'GPU\nNot available: ' + ((status && status.message) || 'No compatible OpenCL GPU detected');
    }

    tooltip += '\nClick to ' + (status && status.enabled ? 'disable' : 'enable') + ' GPU acceleration.';
    button.title = tooltip;
    button.setAttribute('aria-label', tooltip.split('\n')[0]);
}

const gpuStatus = {
    initialize: () => {
        const button = document.getElementById('gpuStatusButton');
        if (!button) {
            return;
        }

        button.addEventListener('click', async () => {
            const checkbox = document.getElementById('settingGpu');
            if (!checkbox) {
                return;
            }
            checkbox.checked = !checkbox.checked;
            await Settings.saveSettings();
        });

        render({ enabled: true, detecting: true });
        module.exports.refresh();
    },

    refresh: async () => {
        if (refreshTimer) {
            clearTimeout(refreshTimer);
            refreshTimer = null;
        }
        const sequence = ++refreshSequence;

        try {
            const status = await Api.getGpuStatus();
            if (sequence !== refreshSequence) {
                return;
            }
            render(status);
            if (status && status.detecting) {
                refreshTimer = setTimeout(() => module.exports.refresh(), 500);
            }
        } catch (e) {
            if (sequence === refreshSequence) {
                render({ enabled: false, ready: false, message: 'Backend unavailable' });
            }
        }
    },

    render: render
};

module.exports = gpuStatus;
