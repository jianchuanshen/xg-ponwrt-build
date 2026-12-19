'use strict';
'require view';
'require fs';
'require poll';

/* XG Console: read-only status page. No forms, no write actions. */

function fmtBytes(v) {
	if (v == null) return '-';
	var units = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0;
	while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
	return v.toFixed(i ? 2 : 0) + ' ' + units[i];
}

function fmtUptime(s) {
	if (s == null) return '-';
	var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600),
	    m = Math.floor(s % 3600 / 60);
	return (d ? d + 'd ' : '') + h + 'h ' + m + 'm';
}

function row(label, value) {
	return E('tr', { 'class': 'tr' }, [
		E('td', { 'class': 'td left', 'width': '33%' }, label),
		E('td', { 'class': 'td left' }, value)
	]);
}

return view.extend({
	load: function() {
		return Promise.all([
			fs.exec('/usr/libexec/xg-console').then(function(r) {
				try { return JSON.parse(r.stdout); } catch (e) { return null; }
			}).catch(function() { return null; }),
			fs.exec('/usr/sbin/ponctl', ['--device', 'pon0', 'status', '--json'])
				.then(function(r) {
					try { return JSON.parse(r.stdout); } catch (e) { return null; }
				}).catch(function() { return null; })
		]);
	},

	render: function(data) {
		var self = this;
		var container = E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, _('XG Console')),
			E('div', { 'class': 'cbi-map-descr' },
				_('Read-only overview: system, ports, PON optics. Refreshes every 5 seconds.')),
			E('div', { 'id': 'xg-console-body' })
		]);
		this.update(container.querySelector('#xg-console-body'), data);
		poll.add(function() {
			return self.load().then(function(d) {
				self.update(container.querySelector('#xg-console-body'), d);
			});
		}, 5);
		return container;
	},

	update: function(body, data) {
		if (!body) return;
		var sys = data[0], pon = data[1];
		var nodes = [];

		/* System */
		var sysRows = [];
		if (sys) {
			sysRows.push(row(_('Uptime'), fmtUptime(sys.uptime_s)));
			sysRows.push(row(_('Load average'),
				(sys.load || []).map(function(v) { return v == null ? '-' : v; }).join(' / ')));
			sysRows.push(row(_('CPU temperature'),
				sys.temp_mc == null ? '-' : (sys.temp_mc / 1000).toFixed(1) + ' °C'));
			sysRows.push(row(_('Memory available'),
				(sys.mem_avail_kb == null ? '-' : Math.round(sys.mem_avail_kb / 1024) + ' MB') +
				' / ' +
				(sys.mem_total_kb == null ? '-' : Math.round(sys.mem_total_kb / 1024) + ' MB')));
			sysRows.push(row(_('Conntrack'),
				(sys.conntrack_count == null ? '-' : sys.conntrack_count) +
				' / ' +
				(sys.conntrack_max == null ? '-' : sys.conntrack_max)));
			sysRows.push(row(_('Flow offloading'),
				sys.flow_offloading == null ? '-' :
					(sys.flow_offloading ? (sys.flow_offloading_hw ? 'hardware' : 'software') : 'off')));
			if (sys.mbi)
				sysRows.push(row(_('MBI counters'),
					E('pre', { 'style': 'margin:0;white-space:pre-wrap' }, sys.mbi.replace(/\\n/g, '\n'))));
		} else {
			sysRows.push(row(_('System'), _('unavailable')));
		}
		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('System')),
			E('table', { 'class': 'table' }, sysRows)
		]));

		/* Ports */
		var portRows = [E('tr', { 'class': 'tr table-titles' }, [
			E('th', { 'class': 'th left' }, _('Port')),
			E('th', { 'class': 'th left' }, _('Link')),
			E('th', { 'class': 'th left' }, _('Speed')),
			E('th', { 'class': 'th left' }, _('RX total')),
			E('th', { 'class': 'th left' }, _('TX total'))
		])];
		((sys && sys.ports) || []).forEach(function(p) {
			portRows.push(E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left' }, p.name),
				E('td', { 'class': 'td left' },
					!p.present ? _('absent') : (p.carrier ? _('up') : _('down'))),
				E('td', { 'class': 'td left' },
					p.speed_mbps == null ? '-' : p.speed_mbps + ' Mbps'),
				E('td', { 'class': 'td left' }, fmtBytes(p.rx_bytes)),
				E('td', { 'class': 'td left' }, fmtBytes(p.tx_bytes))
			]));
		});
		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('Ports')),
			E('table', { 'class': 'table' }, portRows)
		]));

		/* PON optics via ponctl (same command luci-app-pon uses) */
		var ponRows = [];
		if (pon && typeof pon === 'object') {
			var flat = {};
			(function walk(o, prefix) {
				Object.keys(o).forEach(function(k) {
					var v = o[k], key = prefix ? prefix + '.' + k : k;
					if (v && typeof v === 'object' && !Array.isArray(v))
						walk(v, key);
					else if (v == null || typeof v !== 'object')
						flat[key] = v;
				});
			})(pon, '');
			var keys = Object.keys(flat).filter(function(k) {
				return /state|rx|tx|power|temp|voltage|bias|onu|los|fec|bip/i.test(k);
			});
			if (!keys.length) keys = Object.keys(flat).slice(0, 20);
			keys.slice(0, 30).forEach(function(k) {
				ponRows.push(row(k, String(flat[k])));
			});
		}
		if (!ponRows.length)
			ponRows.push(row(_('PON'), _('unavailable')));
		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('PON / Optics')),
			E('table', { 'class': 'table' }, ponRows)
		]));

		while (body.firstChild) body.removeChild(body.firstChild);
		nodes.forEach(function(n) { body.appendChild(n); });
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
