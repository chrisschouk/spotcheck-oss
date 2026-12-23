/** Plain-text reports for the command line tool and the MCP server. */
const LEVEL_WORDS = { low: 'Low', medium: 'Medium', high: 'High' };
const SKIP_WORDS = {
    invalid: 'not a Spotify playlist link',
    duplicate: 'listed more than once',
    spotify_owned: "Spotify's own playlist, which outside tools cannot read",
    not_found: 'not found, it may be private or deleted',
    empty: 'no tracks in it, so nothing to score',
    no_data: 'Spotify did not send the data the score needs',
    error: 'Spotify did not answer, try again',
};
const LIMITS = 'It does not say why anything was flagged, and it cannot see inside Spotify.';
/** The closing line follows the score, so a clean result is never told it shows patterns. */
const CLOSING = {
    low: `A low score means few or none of these signals fired. It is not proof that the playlist is real. ${LIMITS}`,
    medium: `This shows some bot-farm patterns in public data. ${LIMITS}`,
    high: `This shows bot-farm patterns in public data. ${LIMITS}`,
};
function streamFarmLine(signals) {
    const pct = (n) => `${Math.round(n * 100)}%`;
    return (`Stream-farm signals (measured, not scored): ${pct(signals.fanlessPlayShare)} of ${signals.sampled} sampled tracks ` +
        `are played well beyond their artist's following, ${pct(signals.recentAddShare)} were added in the last 30 days, ` +
        `median track popularity ${signals.medianPopularity}, median artist followers ${signals.medianArtistFollowers}.`);
}
export function formatCheck(report) {
    const { playlist } = report;
    const lines = [
        `${playlist.name} by ${playlist.owner}`,
        `${playlist.url}`,
        `${playlist.followers.toLocaleString('en-GB')} followers, ${playlist.tracks.toLocaleString('en-GB')} tracks`,
        '',
        `Risk: ${LEVEL_WORDS[report.level]} (${report.score}/100)`,
        '',
        ...report.factors.map(f => `- ${f.label}: ${f.description}`),
    ];
    if (report.streamFarm)
        lines.push('', streamFarmLine(report.streamFarm));
    lines.push('', CLOSING[report.level]);
    return lines.join('\n');
}
export function formatScan(scan) {
    const { report } = scan;
    const lines = [
        `Scanned ${report.scanned} ${report.scanned === 1 ? 'playlist' : 'playlists'}, ${report.flagged} showing bot-farm patterns.`,
        '',
    ];
    for (const row of report.rows) {
        if (row.kind === 'scored') {
            lines.push(`${row.score}/100 ${LEVEL_WORDS[row.level]}  ${row.name} by ${row.owner} (${row.followers.toLocaleString('en-GB')} followers)`, `    ${row.reason}`, `    ${row.url}`);
        }
        else {
            lines.push(`Skipped ${row.input}: ${SKIP_WORDS[row.why]}`);
        }
    }
    if (scan.overCap > 0)
        lines.push('', `${scan.overCap} further links were left out. The limit is 50 playlists a scan.`);
    const signalled = report.rows.flatMap(row => row.kind === 'scored' && scan.streamFarm[row.playlistId] ? [{ row, s: scan.streamFarm[row.playlistId] }] : []);
    if (signalled.length > 0) {
        lines.push('', 'Stream-farm signals (measured, not scored):');
        for (const { row, s } of signalled)
            lines.push(`- ${row.name}: ${streamFarmLine(s).replace(/^Stream-farm signals \(measured, not scored\): /, '')}`);
    }
    lines.push('', 'Scores come from public data only. They do not say why a distributor flagged anything.');
    return lines.join('\n');
}
