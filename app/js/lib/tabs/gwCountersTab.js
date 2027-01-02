const gwApi = require('../lib/gwApi');
const HeroData = require('../lib/heroData');

// Initialize GUI state
let gwState = {
    defenseHeroes: ['', '', ''],
    minMatches: 20,
    sortMethod: 'recommended',
    ownedOnly: true,
    showAllOwned: false,
    cachedMatchups: new Map()
};

const i18next = global.i18next;

/**
 * Initialize the Guild War Counters tab
 */
module.exports = {
    initialize: async () => {
        console.log('Guild War Counters tab initialized');

        // Load hero IDs into selectors
        await module.exports.loadHeroSelectors();

        // Set up event listeners
        module.exports.setupEventListeners();

        // Initialize with default values from settings
        const settings = require('./settings');
        const gwMinMatches = settings.getOptimizerOptions().settingGwMinMatches || 20;
        const gwSortMethod = settings.getOptimizerOptions().settingGwSortMethod || 'recommended';

        document.getElementById('gwMinMatches').value = gwMinMatches;
        document.getElementById('gwSortMethod').value = gwSortMethod;

        // Update state from UI
        module.exports.updateStateFromUI();
    },

    /**
     * Load all hero data into the defense hero selectors
     */
    async loadHeroSelectors() {
        const allHeroData = HeroData.getAllHeroData();
        const heroSelector1 = document.getElementById('gwDefenseHero1');
        const heroSelector2 = document.getElementById('gwDefenseHero2');
        const heroSelector3 = document.getElementById('gwDefenseHero3');

        // Clear existing options (keep first empty option)
        heroSelector1.innerHTML = '<option value="" data-t>Select hero</option>';
        heroSelector2.innerHTML = '<option value="" data-t>Select hero</option>';
        heroSelector3.innerHTML = '<option value="" data-t>Select hero</option>';

        const names = Object.keys(allHeroData).sort();

        for (var name of names) {
            const hero = allHeroData[name];
            const id = hero._id || name;

            const option1 = document.createElement('option');
            option1.innerHTML = i18next.t(hero.name);
            option1.label = hero.name;
            option1.value = id;
            heroSelector1.add(option1);

            const option2 = document.createElement('option');
            option2.innerHTML = i18next.t(hero.name);
            option2.label = hero.name;
            option2.value = id;
            heroSelector2.add(option2);

            const option3 = document.createElement('option');
            option3.innerHTML = i18next.t(hero.name);
            option3.label = hero.name;
            option3.value = id;
            heroSelector3.add(option3);
        }
    },

    /**
     * Set up all event listeners for the GW Counters tab
     */
    setupEventListeners: () => {
        // Defense hero selectors change - clear results
        ['gwDefenseHero1', 'gwDefenseHero2', 'gwDefenseHero3'].forEach(id => {
            document.getElementById(id).addEventListener('change', () => {
                document.getElementById('gwCountersResults').innerHTML = '';
                gwState.cachedMatchups.clear();
            });
        });

        // Min matches input change
        document.getElementById('gwMinMatches').addEventListener('change', (event) => {
            const value = parseInt(event.target.value, 10);
            if (!isNaN(value) && value >= 1) {
                gwState.minMatches = value;
            }
            event.target.value = gwState.minMatches;
        });

        // Sort method change
        document.getElementById('gwSortMethod').addEventListener('change', (event) => {
            gwState.sortMethod = event.target.value;
        });

        // Owned only toggle
        document.getElementById('gwOwnedOnly').addEventListener('change', (event) => {
            gwState.ownedOnly = event.target.checked;
        });

        // Show all toggle
        document.getElementById('gwShowAllBtn').addEventListener('click', () => {
            gwState.showAllOwned = !gwState.showAllOwned;
            document.getElementById('gwShowAllBtn').textContent = gwState.showAllOwned
                ? i18next.t('Hide teams with heroes I dont own')
                : i18next.t('Show teams with heroes I dont own');
            module.exports.findCounters();
        });

        // Find Counters button
        document.getElementById('gwFindCountersBtn').addEventListener('click', () => {
            module.exports.findCounters();
        });
    },

    /**
     * Update state from UI values
     */
    updateStateFromUI: () => {
        gwState.defenseHeroes = [
            document.getElementById('gwDefenseHero1').value,
            document.getElementById('gwDefenseHero2').value,
            document.getElementById('gwDefenseHero3').value
        ];

        const minMatches = parseInt(document.getElementById('gwMinMatches').value, 10);
        if (!isNaN(minMatches) && minMatches >= 1) {
            gwState.minMatches = minMatches;
        }

        gwState.sortMethod = document.getElementById('gwSortMethod').value;
    },

    /**
     * Find counters for the selected defense team
     * @param {boolean} [forceRefresh=false] - Force refresh cache
     */
    async findCounters(forceRefresh = false) {
        // Update state from UI
        module.exports.updateStateFromUI();

        // Validate selection
        if (gwState.defenseHeroes.some(h => h === '')) {
            document.getElementById('gwCountersResults').innerHTML =
                '<div class="gwNoResults">' +
                i18next.t('Please select exactly 3 defense heroes') +
                '</div>';
            return;
        }

        // Show loading state
        const resultsDiv = document.getElementById('gwCountersResults');
        resultsDiv.innerHTML = '<div class="gwStateInfo">Finding counters...</div>';

        try {
            // Get owned heroes from saves
            const allHeroes = await module.exports.getOwnedHeroes();
            const ownedHeroIds = Object.keys(allHeroes).filter(id => allHeroes[id].owned !== false);

            // Get matchups for the defense team
            const matchups = await gwApi.getOwnedCounters(
                gwState.defenseHeroes,
                ownedHeroIds,
                { minMatches: gwState.minMatches }
            );

            if (!matchups || matchups.length === 0) {
                resultsDiv.innerHTML =
                    '<div class="gwNoResults">' +
                    i18next.t('No counters found matching your criteria') +
                    '</div>';
                return;
            }

            // Rank by Wilson score or other method
            let ranked;
            if (gwState.sortMethod === 'winrate') {
                // Sort by win rate descending
                ranked = matchups.sort((a, b) => {
                    const rateA = a.wins / Math.max(a.totalMatches, 1);
                    const rateB = b.wins / Math.max(b.totalMatches, 1);
                    return rateB - rateA || b.totalMatches - a.totalMatches;
                });
            } else if (gwState.sortMethod === 'matches') {
                // Sort by total matches descending
                ranked = matchups.sort((a, b) => b.totalMatches - a.totalMatches);
            } else if (gwState.sortMethod === 'wins') {
                // Sort by wins descending
                ranked = matchups.sort((a, b) => b.wins - a.wins || b.totalMatches - a.totalMatches);
            } else {
                // Default: Wilson score ranking
                ranked = gwApi.rankByWilsonScore(matchups);
            }

            // Format results for UI
            const heroData = HeroData.getAllHeroData();
            const formatted = gwApi.formatResults(ranked, heroData);

            // Apply ownership filtering display
            const showMissing = !gwState.ownedOnly || gwState.showAllOwned;

            // Display results
            let html = '';
            formatted.forEach((result, index) => {
                const missingHeroes = result.attackHeroes.filter(id => {
                    return !ownedHeroIds[id];
                });

                html += `
                    <div class="gwCounterResult" data-rank="${index + 1}">
                        <div class="gwCounterRank">${index + 1}.</div>
                        <div class="gwCounterHeroes">
                            ${result.attackHeroes.map(id => {
                                const hero = heroData[id];
                                const portrait = hero && hero.assets ? hero.assets.icon : null;
                                const name = hero ? hero.name : id;
                                const owned = ownedHeroIds[id] ? 'owned' : 'missing';
                                const missingHtml = missingHeroes.includes(id)
                                    ? `<span class="gwMissing">${i18next.t('Missing')}</span>`
                                    : '';
                                return `
                                    <div class="gwCounterHero${owned === 'missing' ? ' missing' : ''}" 
                                         title="${name}">
                                        ${portrait ? `<img src="${portrait}" width="32" height="32" />` : '<div class="gwHeroPlaceholder">H</div>'}
                                        <span>${i18next.t(name)}</span>
                                        ${missingHtml}
                                    </div>
                                `;
                            }).join('')}
                        </div>
                        <div class="gwCounterStats">
                            <span class="gwStat">${i18next.t('Win rate')}: ${result.winRate}%</span>
                            <span class="gwStat">${i18next.t('Wins')}: ${result.wins}</span>
                            <span class="gwStat">${i18next.t('Losses')}: ${result.losses}</span>
                            <span class="gwStat">${i18next.t('Draws')}: ${result.draws}</span>
                            <span class="gwStat">${i18next.t('Matches')}: ${result.totalMatches}</span>
                            ${result._wilsonsScore !== undefined ? `<span class="gwStat">${i18next.t('Reliability')}: ${result._wilsonsScore.toFixed(3)}</span>` : ''}
                        </div>
                        ${missingHeroes.length > 0 && showMissing
                            ? `<div class="gwMissingNote">${i18next.t('${missingHeroes.length} hero(es) not owned')}</div>`
                            : ''}
                    </div>
                `;
            });

            if (formatted.length === 0) {
                resultsDiv.innerHTML =
                    '<div class="gwNoResults">' +
                    i18next.t('No counters found matching your criteria') +
                    '</div>';
            } else {
                resultsDiv.innerHTML = html;
            }

        } catch (error) {
            console.error('Error finding counters:', error);
            resultsDiv.innerHTML =
                '<div class="gwNoResults">' +
                i18next.t('Error finding counters:') + ' ' + error.message +
                '</div>';
        }
    },

    /**
     * Get owned heroes from saved data
     * @returns {Object} Object of hero data with ownership info
     */
    async getOwnedHeroes() {
        try {
            const saves = require('./saves');
            const allHeroes = await saves.getAllHeroes();

            // Mark all heroes as owned (the app tracks owned heroes differently)
            // For GW Counters, we consider heroes in the saved data as owned
            const owned = {};
            if (allHeroes && allHeroes.heroes) {
                allHeroes.heroes.forEach(hero => {
                    const id = hero._id || hero.id || hero.code;
                    if (id) {
                        owned[id] = { name: hero.name || id, owned: true };
                    }
                });
            }

            return owned;
        } catch (error) {
            console.error('Error getting owned heroes:', error);
            return {};
        }
    }
};