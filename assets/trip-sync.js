/* Three-way merging for shared trips. No network or UI side effects. */
(function (root) {
    const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
    const equal = (a, b) => {
        if (a === b) return true;
        if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => equal(v, b[i]));
        if (!object(a) || !object(b)) return false;
        const keys = Object.keys(a);
        return keys.length === Object.keys(b).length && keys.every(key => Object.prototype.hasOwnProperty.call(b, key) && equal(a[key], b[key]));
    };
    const editable = trip => ({
        days: (trip.days || []).map(day => ({ ...clone(day), items: (Array.isArray(day.items) ? day.items : []).map(item => ({ ...clone(item), error: item.error || false })) })).sort((a, b) => String(a.fullDate || '').localeCompare(String(b.fullDate || ''))),
        expenses: clone(trip.expenses || []),
        settings: { name: '新旅程', location: '', currency: '€', rate: 34.5, isLocked: false, password: '', themeColor: '', mapProvider: 'auto', ledgerGroups:[], ledgerPayments:[], ...clone(trip.settings || {}) },
        participants: clone(trip.participants || []), todos: clone(trip.todos || []),
        flights: trip.flights ? clone(Object.values(trip.flights)) : []
    });
    const merge = (base, local, remote) => {
        const conflicts = [];
        const visit = (before, ours, theirs, path) => {
            if (equal(ours, before)) return clone(theirs);
            if (equal(theirs, before) || equal(ours, theirs)) return clone(ours);
            if (object(before) && object(ours) && object(theirs)) {
                const result = {};
                for (const key of new Set([...Object.keys(before), ...Object.keys(ours), ...Object.keys(theirs)])) {
                    const value = visit(before[key], ours[key], theirs[key], `${path}/${key}`);
                    if (value !== undefined) result[key] = value;
                }
                return result;
            }
            if (Array.isArray(before) && Array.isArray(ours) && Array.isArray(theirs)) {
                const values = [...before, ...ours, ...theirs];
                const key = ['id', 'fullDate'].find(k => values.length && values.every(v => object(v) && v[k] !== undefined) && [before, ours, theirs].every(a => new Set(a.map(v => String(v[k]))).size === a.length));
                if (key) {
                    const index = array => new Map(array.map(v => [String(v[key]), v]));
                    const b = index(before), l = index(ours), r = index(theirs), merged = new Map();
                    for (const id of new Set([...b.keys(), ...l.keys(), ...r.keys()])) {
                        const value = visit(b.get(id), l.get(id), r.get(id), `${path}/${id}`);
                        if (value !== undefined) merged.set(id, value);
                    }
                    const common = [...b.keys()].filter(id => l.has(id) && r.has(id) && merged.has(id));
                    const order = map => [...map.keys()].filter(id => common.includes(id));
                    const bo = order(b), lo = order(l), ro = order(r);
                    if (!equal(lo, bo) && !equal(ro, bo) && !equal(lo, ro)) conflicts.push(`${path}/order`);
                    const primary = equal(lo, bo) ? r : l;
                    const secondary = primary === r ? l : r;
                    const ids = [...primary.keys()].filter(id => merged.has(id));
                    const other = [...secondary.keys()].filter(id => merged.has(id));
                    for (let i = 0; i < other.length; i++) {
                        const id = other[i];
                        if (ids.includes(id)) continue;
                        const next = other.slice(i + 1).find(candidate => ids.includes(candidate));
                        if (next) ids.splice(ids.indexOf(next), 0, id); else ids.push(id);
                    }
                    return ids.map(id => merged.get(id));
                }
            }
            conflicts.push(path || '/');
            return clone(ours);
        };
        const value = visit(base, local, remote, '');
        return { value, conflicts };
    };
    const views = ['flight','plan','map','voucher','todo','money'];
    const dateKey = (date, zone) => {
        const parts = new Intl.DateTimeFormat('en-US', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
        const read = type => parts.find(p=>p.type===type)?.value;
        return `${read('year')}-${read('month')}-${read('day')}`;
    };
    const tripToday = (settings={}, date=new Date()) => {
        if(typeof settings.timeZone==='string'){
            try{return dateKey(date,settings.timeZone);}catch{}
        }
        const place = `${settings.location||''} ${settings.name||''}`;
        const namedZones = [
            [/jeju|korea|seoul|busan|韓國|濟州|济州|首爾|釜山/i,'Asia/Seoul'],
            [/japan|osaka|tokyo|kyoto|okinawa|日本|大阪|東京|京都|沖繩/i,'Asia/Tokyo'],
            [/lisbon|portugal|lisboa|葡萄牙|里斯本/i,'Europe/Lisbon'],
            [/london|united kingdom|英國|倫敦/i,'Europe/London'],
            [/prague|czech|布拉格|捷克/i,'Europe/Prague'],
            [/italy|rome|venice|義大利|羅馬|威尼斯/i,'Europe/Rome'],
            [/austria|vienna|奧地利|維也納/i,'Europe/Vienna'],
            [/hungary|budapest|匈牙利|布達佩斯/i,'Europe/Budapest'],
        ];
        return dateKey(date,namedZones.find(([pattern])=>pattern.test(place))?.[1] || 'Asia/Taipei');
    };
    const dateList = trip => (Array.isArray(trip?.days) ? trip.days : []).map(d=>d?.fullDate).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d || '')).sort();
    const openTrip = ({trips={},savedId='',room='',pinned=false,order=[],now=new Date()}={}) => {
        const known = id=>Object.prototype.hasOwnProperty.call(trips,id) && trips[id];
        const list = [...new Set([...(Array.isArray(order)?order:[]),...Object.keys(trips)])].filter(known);
        const requested = room ? list.find(id=>id.toLowerCase()===room || String(trips[id]?.settings?.roomCode||'').trim().toLowerCase()===room) : '';
        if(pinned && requested) return requested;
        const info = list.map(id=>({id,today:tripToday(trips[id]?.settings,now),dates:dateList(trips[id])}));
        const active=info.filter(x=>x.dates[0]<=x.today && x.today<=x.dates.at(-1));
        if(active.length) return active.find(x=>x.id===savedId)?.id || active.find(x=>x.id===requested)?.id || active[0].id;
        if(known(savedId)) return savedId;
        if(requested) return requested;
        const upcoming=info.filter(x=>x.dates[0]>x.today).sort((a,b)=>a.dates[0].localeCompare(b.dates[0]));
        const past=info.filter(x=>x.dates.at(-1)<x.today).sort((a,b)=>b.dates.at(-1).localeCompare(a.dates.at(-1)));
        return upcoming[0]?.id || past[0]?.id || list[0] || null;
    };
    const openView = ({days=[],backups=[],today='',preferToday=false,saved={},keep=null}={}) => {
        const dates=days.map(d=>d.fullDate).filter(Boolean), has=x=>dates.includes(x);
        const fallback=dates.filter(d=>d<=today).at(-1) || dates[0] || '';
        const goodBackup = id=>backups.some(b=>b.id===id)?id:'';
        if(keep) return {date:has(keep.date)?keep.date:fallback,view:keep.view,backup:goodBackup(keep.backup)};
        if(preferToday && has(today)) return {date:today,view:'plan',backup:''};
        const view=views.includes(saved.view)?saved.view:'plan';
        return {date:has(saved.date)?saved.date:fallback,view,backup:['plan','map'].includes(view)?goodBackup(saved.backup):''};
    };
    root.TripSync = { clone, equal, editable, merge, tripToday, openTrip, openView };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.TripSync;
})(globalThis);
