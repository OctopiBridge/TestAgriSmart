/* Analytics page: charts built from stored sensor readings */
(function () {
    const $ = (id) => document.getElementById(id);
    const base = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || 'http://127.0.0.1:5001';
    const API = base.replace(/\/(api\/?)?$/, '') + '/api/readings/history';
    const COLORS = { A: '#15803D', B: '#B91C1C', C: '#0E7490', D: '#B45309' };
    let rows = [], empty = false;

    $('range').innerHTML = '<option value="15">Last 15 minutes</option><option value="1440">Last 24 hours</option><option value="10080">Last 7 days</option>';

    const fields = () => ($('field').value ? [$('field').value] : ['A', 'B', 'C', 'D']);
    const pick = (sensor, field) => rows.filter((r) => r.sensor_type === sensor && r.field_name === field);
    const latest = (sensor) => fields().map((f) => pick(sensor, f).at(-1)).filter(Boolean);
    const mean = (list) => list.reduce((sum, r) => sum + r.avg, 0) / list.length;
    const show = (sensor, unit) => (latest(sensor).length ? mean(latest(sensor)).toFixed(1) + unit : '–');
    const legend = () => `<small>${fields().map((f) => `<span style="color:${COLORS[f]}">●</span> Field ${f}`).join(' · ')}</small>`;

    const DARK = '#0F5238', GREEN = '#15803D', RED = '#B91C1C', ORANGE = '#B45309', GREY = '#57534E', BLUE = '#0E7490';

    // One value per time point, averaged over the selected fields
    function trend(sensor) {
        const groups = new Map();
        rows.filter((r) => r.sensor_type === sensor && fields().includes(r.field_name))
            .forEach((r) => groups.set(r.t, [...(groups.get(r.t) || []), r.avg]));
        return [...groups].map(([t, v]) => [t, v.reduce((x, y) => x + y, 0) / v.length]);
    }
    const svg = (body) => `<svg viewBox="0 0 300 120">${body}</svg>`;
    const note = (text) => `<small>${text}</small>`;
    const key = (list) => note(list.map(([name, color]) => `<span style="color:${color}">●</span> ${name}`).join(' · '));

    function chart(series) {
        const all = series.flatMap((s) => s.data);
        if (!all.length) return '<p>No readings yet.</p>';
        const times = all.map((p) => p[0]), first = Math.min(...times), width = Math.max(...times) - first || 1;
        const scale = (list) => [Math.min(...list), Math.max(...list) - Math.min(...list) || 1];
        const shared = scale(all.filter((_, i) => i >= 0).map((p) => p[1]));
        return svg(series.map((s) => {
            if (!s.data.length) return '';
            const [min, height] = s.own ? scale(s.data.map((p) => p[1])) : shared;
            const points = s.data.map(([t, v]) => `${((t - first) / width) * 296 + 2},${110 - ((v - min) / height) * 100}`);
            return `<polyline fill="none" stroke="${s.color}" stroke-width="2" ${s.own ? 'stroke-dasharray="4 3"' : ''} points="${points.join(' ')}"/>`;
        }).join(''));
    }
    function bars(values, colors, labels) {
        if (!values.length) return '<p>No data yet.</p>';
        const max = Math.max(...values) || 1, step = 300 / values.length;
        return svg(values.map((v, i) => `<rect x="${i * step + step * 0.25}" y="${100 - (v / max) * 85}" width="${step * 0.5}" height="${(v / max) * 85}" rx="2" fill="${colors[i % colors.length]}"/>` +
            `<text x="${i * step + step / 2}" y="115" font-size="9" fill="currentColor" text-anchor="middle">${labels[i]}</text>`).join(''));
    }
    function donut(parts) {
        const total = parts.reduce((sum, p) => sum + p[1], 0);
        let offset = 0;
        const rings = parts.map(([, value, color]) => {
            const share = total ? (value / total) * 100 : 0;
            const ring = `<circle cx="150" cy="60" r="44" fill="none" stroke="${color}" stroke-width="14" pathLength="100" stroke-dasharray="${share} ${100 - share}" stroke-dashoffset="${-offset}"/>`;
            offset += share;
            return ring;
        }).join('');
        return svg(`${rings}<text x="150" y="66" font-size="18" fill="currentColor" text-anchor="middle">${total}</text>`) +
            key(parts.map(([name, value, color]) => [`${name} (${value})`, color]));
    }
    // Counts each time a field goes out of range (not every reading)
    function episodes(sensor, bad) {
        return fields().reduce((total, f) => {
            const flags = pick(sensor, f).map((r) => bad(r.avg));
            return total + flags.filter((flag, i) => flag && !flags[i - 1]).length;
        }, 0);
    }
    function stored(name, fallback) {
        try { return JSON.parse(localStorage.getItem(name)) || fallback; } catch (e) { return fallback; }
    }

    const card = (title, body) => `<article class="ui-card an-card"><h2>${title}</h2>${empty ? '<p>No data for this period.</p>' : body}</article>`;
    const kpi = (label, value, sub) => `<article class="ui-card an-card"><p>${label}</p><strong>${empty ? '–' : value}</strong><small>${sub}</small></article>`;

    function render() {
        const minutes = Number($('range').value);
        const temp = trend('air_temperature'), light = trend('light');
        const temps = temp.map((p) => p[1]), lux = light.map((p) => p[1]);
        const sunlight = (lux.filter((v) => v > 10000).length * minutes * 2) / 3600;
        const events = [
            ['Moisture', episodes('soil_moisture', (v) => v <= 30 || v > 90), DARK],
            ['Temperature', episodes('air_temperature', (v) => v < 10 || v > 40), ORANGE],
            ['Motion', episodes('motion', (v) => v > 0), RED]
        ];
        const motion = new Map();
        rows.filter((r) => r.sensor_type === 'motion' && fields().includes(r.field_name))
            .forEach((r) => motion.set(r.t, (motion.get(r.t) || 0) + r.total));
        const recent = [...motion].sort((x, y) => x[0] - y[0]).slice(-8);
        const clock = (t) => new Date(t * minutes * 2000).toTimeString().slice(0, 5);
        const moist = fields().map((f) => [f, pick('soil_moisture', f).at(-1)]).filter((x) => x[1]);

        const devices = stored('agrismart.demo.devices.v1', []);
        const health = [['Active', GREEN], ['Maintenance', ORANGE], ['Offline', RED], ['Inactive', GREY]]
            .map(([status, color]) => [status, devices.filter((d) => d.status === status).length, color]);
        const runs = stored('agrismart.operations', {}).history || [];
        const irrigation = fields().map((f) => runs.filter((r) => r.type === 'Drip irrigation' && r.field.startsWith('Field ' + f))
            .reduce((sum, r) => sum + (parseInt(r.duration, 10) || 0), 0));

        const nutrients = [['N', 'soil_nitrogen', ORANGE], ['P', 'soil_phosphorus', GREY], ['K', 'soil_potassium', GREEN], ['pH', 'soil_ph', BLUE]];
        const now = (sensor) => { const last = trend(sensor).at(-1); return last ? last[1].toFixed(1) : '–'; };

        $('kpis').innerHTML =
            kpi('Average moisture', show('soil_moisture', '%'), 'Latest readings') +
            kpi('Peak temperature', temps.length ? Math.max(...temps).toFixed(1) + ' °C' : '–', 'Selected period') +
            kpi('Estimated sunlight hours', sunlight.toFixed(1) + ' hrs', 'Above 10,000 lx') +
            kpi('Total events', events.reduce((sum, e) => sum + e[1], 0), 'Selected period');

        $('charts').innerHTML =
            card('Soil moisture per field', chart(fields().map((f) => ({ color: COLORS[f], data: pick('soil_moisture', f).map((r) => [r.t, r.avg]) }))) + legend()) +
            card('Soil nutrients (NPK) and pH', chart(nutrients.map(([n, s, color]) => ({ color, data: trend(s), own: n === 'pH' }))) +
                key(nutrients.map(([n, s, color]) => [`${n} ${now(s)}`, color]))) +
            card('Air temperature (°C)', chart([{ color: ORANGE, data: temp }]) +
                note(temps.length ? `Min ${Math.min(...temps).toFixed(1)} °C · Max ${Math.max(...temps).toFixed(1)} °C` : '')) +
            card('Light intensity (lux)', chart([{ color: ORANGE, data: light }]) +
                note(lux.length ? `Peak ${Math.round(Math.max(...lux)).toLocaleString()} lx` : '')) +
            card('Motion detections', bars(recent.map((m) => m[1]), [DARK, DARK, DARK, ORANGE], recent.map((m) => clock(m[0])))) +
            card('Latest moisture by field', bars(moist.map((x) => x[1].avg), moist.map((x) => COLORS[x[0]]), moist.map((x) => `${x[0]}: ${x[1].avg.toFixed(0)}%`))) +
            card('Events by category', donut(events)) +
            card('Device health', devices.length ? donut(health) : '<p>Open Device Management once to load devices.</p>') +
            card('Irrigation runtime by field (min)', irrigation.some(Boolean) ? bars(irrigation, [BLUE], fields()) : '<p>No completed pump runs yet. Start and stop a pump in Operations.</p>');

        $('exportBtn').disabled = empty || !rows.length;
        $('emptyBtn').textContent = empty ? 'Show data' : 'Preview empty';
    }

    async function load() {
        try {
            const response = await fetch(`${API}?minutes=${$('range').value}`);
            if (!response.ok) throw new Error(response.status);
            rows = await response.json();
            render();
        } catch (error) {
            $('charts').innerHTML = card('Cannot load readings', '<p>Is app.py running?</p>');
        }
    }

    $('range').addEventListener('change', load);
    $('field').addEventListener('change', render);
    $('emptyBtn').addEventListener('click', () => { empty = !empty; render(); });
    $('exportBtn').addEventListener('click', () => {
        const lines_ = rows.filter((r) => fields().includes(r.field_name))
            .map((r) => [new Date(r.t * $('range').value * 2000).toISOString(), r.sensor_type, r.field_name, r.avg.toFixed(2)].join(','));
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([['time,sensor,field,average', ...lines_].join('\n')], { type: 'text/csv' }));
        link.download = 'analytics.csv';
        link.click();
        URL.revokeObjectURL(link.href);
    });
    load();
    setInterval(load, 5000);
})();