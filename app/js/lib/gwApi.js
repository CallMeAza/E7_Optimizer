// Guild War Counter Finder API service
// Fetches matchup data from ep7guildwar.duckdns.org
// Implements pagination, caching, quota handling, and error handling.

const FETCH_TIMEOUT = 15000;
const DEFAULT_MIN_MATCHES = 20;
const DEFAULT_PAGE_SIZE = 30;

// Cache storage in app config folder
const CACHE_KEY = 'gw_counter_finder_cache';
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

const BASE_URL = 'https://ep7guildwar.duckdns.org/api/v1';

// Store last quota info
let quotaInfo = { remaining: null, reset: null };

/**
 * Fetch with error handling and timeout
 */
async function fetchWithTimeout(url, options = {}) {
    const { timeout = FETCH_TIMEOUT } = options;
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), timeout);
    
    try {
        const response = await fetch(url, {
            ...options,
            signal: abortController.signal
        });
        clearTimeout(timeoutId);
        
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        return response;
    } catch (error) {
        clearTimeout(timeoutId);
        throw error;
    }
}

/**
 * Get cached data or fetch fresh
 */
async function getCachedOrFetch(cacheKey, fetchFn) {
    try {
        const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
        if (cached) {
            const { timestamp, data } = cached;
            if (Date.now() - timestamp < CACHE_TTL) {
                return data;
            }
        }
    } catch (e) {
        // Cache miss or error
    }
    
    const data = await fetchFn();
    
    try {
        localStorage.setItem(cacheKey, JSON.stringify({
            timestamp: Date.now(),
            data: data
        }));
    } catch (e) {
        // localStorage full or disabled
    }
    
    return data;
}

/**
 * Parse API quota headers and update quota state
 */
function updateQuotaInfo(response) {
    try {
        const remaining = response.headers.get('x-ratelimit-remaining');
        const reset = response.headers.get('x-ratelimit-reset');
        if (remaining !== null) {
            quotaInfo.remaining = parseInt(remaining, 10);
        }
        if (reset !== null) {
            quotaInfo.reset = parseInt(reset, 10);
        }
    } catch (e) {
        // Ignore quota header parsing errors
    }
}

/**
 * Hero ID normalization: sort hero IDs so order doesn't matter
 * @param {string[]} heroIds - Array of 3 hero IDs
 * @returns {string[]} - Sorted array of hero IDs
 */
function normalizeHeroIds(heroIds) {
    return [...heroIds].sort();
}

/**
 * Check if user owns all heroes in the team
 * @param {string[]} heroIds - Array of 3 hero IDs
 * @param {Object} allHeroes - Object of all owned heroes from saved data
 * @returns {boolean} - True if user owns all heroes
 */
function checkOwnership(heroIds, allHeroes) {
    return heroIds.every(id => allHeroes[id] !== undefined);
}

/**
 * API Service for Guild War Counters
 */
module.exports = {

    /**
     * Initialize the API service - load cached data
     */
    initialize: async () => {
        // Cache is managed via localStorage, no explicit init needed
        console.log('Guild War Counter Finder API initialized');
    },

    /**
     * Get matchups for a given defense team.
     * @param {string[]} defenseHeroes - Array of 3 hero IDs/ codes
     * @param {Object} [options] - Additional options
     * @param {number} [options.minMatches=20] - Minimum total matches filter
     * @param {number} [options.page=0] - Page number
     * @param {number} [options.size=30] - Page size
     * @returns {Promise<Object>} - Matchups data with pagination info
     */
    async getMatchups(defenseHeroes, options = {}) {
        const {
            minMatches = DEFAULT_MIN_MATCHES,
            page = 0,
            size = DEFAULT_PAGE_SIZE
        } = options;

        const normalizedDefense = normalizeHeroIds(defenseHeroes);
        const defenseHash = normalizedDefense.join(',');
        const cacheKey = `gw_matchups_${defenseHash}_${page}_${size}`;

        // Try cache first
        const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
        if (cached) {
            console.log('Using cached matchups data');
            return cached.data;
        }

        // Build query parameters
        const params = new URLSearchParams({
            sort: 'TOTAL_MATCHES',
            minMatches: minMatches.toString(),
            page: page.toString(),
            size: size.toString()
        });

        const url = `${BASE_URL}/matchups?${params}`;

        try {
            const response = await fetchWithTimeout(url);
            updateQuotaInfo(response);
            const data = await response.json();
            
            // Cache the result
            try {
                localStorage.setItem(cacheKey, JSON.stringify({
                    timestamp: Date.now(),
                    data: data
                }));
            } catch (e) {
                // Cache full or disabled
            }
            
            return data;
        } catch (error) {
            console.error('Error fetching matchups:', error);
            // Return empty result on error
            return {
                data: [],
                totalPages: 0,
                page: page,
                size: size,
                error: error.message
            };
        }
    },

    /**
     * Get match details for a specific attack team.
     * @param {string[]} attackHeroes - Array of 3 hero IDs
     * @param {Object} [options] - Additional options
     * @returns {Promise<Object>} - Match details data
     */
    async getMatches(attackHeroes) {
        const normalizedAttack = normalizeHeroIds(attackHeroes);
        const attackHash = normalizedAttack.join(',');
        const cacheKey = `gw_matches_${attackHash}`;

        const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
        if (cached) {
            console.log('Using cached matches data');
            return cached.data;
        }

        const params = new URLSearchParams({
            sort: 'TOTAL_MATCHES',
            page: '0',
            size: '30'
        });

        const url = `${BASE_URL}/matches?${params}`;

        try {
            const response = await fetchWithTimeout(url);
            updateQuotaInfo(response);
            const data = await response.json();
            
            // Cache the result
            try {
                localStorage.setItem(cacheKey, JSON.stringify({
                    timestamp: Date.now(),
                    data: data
                }));
            } catch (e) {
                // Cache full or disabled
            }
            
            return data;
        } catch (error) {
            console.error('Error fetching matches:', error);
            return { data: [], error: error.message };
        }
    },

    /**
     * Check remaining quota
     */
    getQuotaInfo: () => ({...quotaInfo}),

    /**
     * Get all matchups matching a defense team, filtering by owned heroes
     * @param {string[]} defenseHeroes - 3 hero IDs selected by user
     * @param {Object} ownedHeroes - Object of hero IDs the user owns
     * @param {Object} [options] - Additional options
     * @param {number} [options.minMatches=20] - Minimum total matches
     * @returns {Promise<Array>} - Matchup records that match the defense and have owned attackers
     */
    async getOwnedCounters(defenseHeroes, ownedHeroes, options = {}) {
        const {
            minMatches = DEFAULT_MIN_MATCHES
        } = options;

        // Get all matchups for this defense
        const matchupsResponse = await this.getMatchups(defenseHeroes, {
            minMatches,
            page: 0,
            size: 1000 // Large page to get all matching records
        });
        
        if (matchupsResponse.error || !matchupsResponse.data) {
            console.error('Error getting matchups:', matchupsResponse.error);
            return [];
        }

        // Filter matchups where defense heroes match (regardless of order)
        const normalizedDefense = normalizeHeroIds(defenseHeroes);
        
        const matchingMatchups = matchupsResponse.data.filter(record => {
            // Sort defense heroes for comparison
            const recordDefense = normalizeHeroIds(record.defenseHeroes);
            // Check if defense matches exactly
            return recordDefense[0] === normalizedDefense[0] &&
                   recordDefense[1] === normalizedDefense[1] &&
                   recordDefense[2] === normalizedDefense[2];
        });
        
        // Further filter to only include attacking teams with owned heroes
        const ownedCounters = matchingMatchups.filter(record => {
            // Normalize attack heroes from the record
            const recordAttack = normalizeHeroIds(record.attackHeroes);
            // Check if user owns all 3 attacking heroes
            return checkOwnership(recordAttack, ownedHeroes);
        });
        
        return ownedCounters;
    },

    /**
     * Rank counters using Wilson score lower confidence bound
     * @param {Array} counters - Array of counter objects with wins/losses/draws
     * @param {number} [confidence=0.95] - Confidence level
     * @returns {Array} - Counters sorted by Wilson score (descending)
     */
    rankByWilsonScore: (counters, confidence = 0.95) => {
        const z = 1.96; // 95% confidence
        
        return counters.map(counter => {
            const { wins, losses, draws, totalMatches } = counter;
            const p = wins / totalMatches; // win rate
            
            // Wilson score lower bound
            const wilsonsLower = (p * totalMatches + z * z / 2 - z * Math.sqrt(
                Math.pow(p * (1 - p), 2) / totalMatches + z * z / (4 * Math.pow(totalMatches, 2))
            )) / (1 + z * z / totalMatches);
            
            return {
                ...counter,
                _wilsonsScore: wilsonsLower,
                _winRate: p * 100, // Display win rate as percentage
                _sampleSize: totalMatches
            };
        }).sort((a, b) => {
            // Sort by Wilson score descending, then by sample size descending as tiebreaker
            if (b._wilsonsScore !== a._wilsonsScore) {
                return b._wilsonsScore - a._wilsonsScore;
            }
            return b._sampleSize - a._sampleSize;
        });
    },

    /**
     * Format counter data for UI display
     * @param {Array} rankedCounters - Ranked counters from rankByWilsonScore
     * @param {Object} heroData - Hero metadata for portraits/names
     * @returns {Array} - Formatted counter results for UI
     */
    formatResults: (rankedCounters, heroData) => {
        return rankedCounters.slice(0, 10).map((counter, index) => {
            const { wins, losses, draws, totalMatches, _winRate, _wilsonsScore, _sampleSize } = counter;
            const attackHeroes = normalizeHeroIds(counter.attackHeroes);
            
            // Get hero names and portraits from metadata
            const heroInfos = attackHeroes.map(id => {
                const hero = heroData[id];
                return hero ? {
                    name: hero.name || id,
                    portrait: hero.assets ? hero.assets.icon : null
                } : {
                    name: id,
                    portrait: null
                };
            });
            
            return {
                rank: index + 1,
                attackHeroes: attackHeroes,
                heroInfos,
                winRate: Math.round(_winRate),
                wins,
                losses,
                draws,
                totalMatches,
                _wilsonsScore,
                _sampleSize: _sampleSize
            };
        });
    }
};