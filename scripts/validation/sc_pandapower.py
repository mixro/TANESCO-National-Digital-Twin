"""
Reference short-circuit results for tests/shortcircuit.test.ts, computed with
pandapower (IEC 60909, case max, method B peak factor, meshed topology).

    pip install pandapower==3.5.6
    python scripts/validation/sc_pandapower.py > tests/fixtures/sc-pandapower.json

The network is a made-up 6-bus meshed 132 kV system with two external grids and
one generator, so every element type the browser engine uses is exercised.
"""
import json
import pandapower as pp
import pandapower.shortcircuit as sc

net = pp.create_empty_network(sn_mva=100)
kv = 132.0
buses = [pp.create_bus(net, vn_kv=kv, name=f"B{i}") for i in range(6)]
lines = [  # from, to, km, r ohm/km, x ohm/km
    (0, 1, 40, 0.12, 0.40),
    (1, 2, 65, 0.12, 0.40),
    (2, 3, 30, 0.08, 0.38),
    (3, 0, 55, 0.12, 0.42),
    (1, 4, 80, 0.16, 0.41),
    (4, 5, 25, 0.16, 0.41),
    (2, 5, 90, 0.12, 0.40),
]
for a, b, km, r, x in lines:
    pp.create_line_from_parameters(net, buses[a], buses[b], length_km=km, r_ohm_per_km=r, x_ohm_per_km=x, c_nf_per_km=0, max_i_ka=1)
ext = [(0, 2500.0, 0.1), (3, 900.0, 0.2)]  # bus, Sk" MVA, R/X
for b, s, rx in ext:
    pp.create_ext_grid(net, buses[b], s_sc_max_mva=s, rx_max=rx)
gen = dict(bus=5, sn_mva=120.0, xdss_pu=0.2, rdss_ohm=0.9, cos_phi=0.85)
pp.create_gen(net, buses[gen["bus"]], p_mw=90, vm_pu=1.0, sn_mva=gen["sn_mva"], vn_kv=kv,
              xdss_pu=gen["xdss_pu"], rdss_ohm=gen["rdss_ohm"], cos_phi=gen["cos_phi"])

sc.calc_sc(net, case="max", ip=True, kappa_method="B", topology="meshed")
out = {
    "kv": kv,
    "c": 1.1,
    "lines": [dict(a=a, b=b, km=km, r=r, x=x) for a, b, km, r, x in lines],
    "extGrids": [dict(bus=b, skMva=s, rx=rx) for b, s, rx in ext],
    "gen": gen,
    "ikss_ka": [round(float(v), 6) for v in net.res_bus_sc.ikss_ka],
    "ip_ka": [round(float(v), 6) for v in net.res_bus_sc.ip_ka],
    "pandapower": pp.__version__,
}
print(json.dumps(out, indent=2))
