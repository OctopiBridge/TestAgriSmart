/* Shows soil moisture readings and sends manual ones */
(function () {
    const $ = (id) => document.getElementById(id);
    const base = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || 'http://127.0.0.1:5001';
    const URL_ = base.replace(/\/(api\/?)?$/, '') + '/api/readings';
    async function refresh() {
        try {
            const response = await fetch(URL_);
            if (!response.ok) throw new Error(response.status);
            const list = await response.json();
            const live = list.some((r) => r.source === 'simulation' && r.age < 10);
            $('simState').textContent = 'Backend connected. Simulator ' + (live ? 'is sending.' : 'is not sending.');
            $('latest').textContent = list.length ? `Latest: ${list[0].sensor_type} ${list[0].value}, field ${list[0].field_name}` : 'No readings yet';
            $('rows').replaceChildren(...list.map((r) => {
                const tr = document.createElement('tr');
                const time = new Date(r.created_at.replace(' ', 'T') + 'Z').toLocaleTimeString();
                [time, r.field_name, r.sensor_type, r.value, r.source].forEach((text) => {
                    tr.insertCell().textContent = text;
                });
                return tr;
            }));
        } catch (error) {
            $('simState').textContent = 'Cannot reach the backend. Is app.py running?';
        }
    }

    $('manualForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        const data = new FormData(event.target);
        try {
            const response = await fetch(URL_, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sensor: data.get('sensor'), field: data.get('field'), value: data.get('value'), source: 'manual' })
            });
            $('sendResult').textContent = response.ok ? 'Sent' : 'Rejected';
        } catch (error) {
            $('sendResult').textContent = 'Failed to send';
        }
        refresh();
    });

    refresh();
    setInterval(refresh, 3000);
})();