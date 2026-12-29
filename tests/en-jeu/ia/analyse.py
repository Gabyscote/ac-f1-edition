"""python3 analyse.py resultat-propre [resultat-origine] : depassements, contacts, ralentissements anormaux, sens du decalage, aller-retours."""
import collections, csv, glob, os, re, sys
def lire(d):
    r = collections.defaultdict(list)
    for f in sorted(glob.glob(os.path.join(d, 'essai_ia_*.csv'))):
        for l in csv.reader(open(f)):
            r[int(l[1])].append(dict(t=float(l[0]), tour=int(l[2]), s=float(l[3]), v=float(l[4]), x=float(l[5]), z=float(l[6]), lx=float(l[7]), lz=float(l[8]), gaz=float(l[9]), frein=float(l[10]), mode=l[11], off=float(l[12]), cible=l[13], prud=float(l[14]), coupe=l[15], place=int(l[16]), etat=int(l[17])))
    return r
for d in sys.argv[1:]:
    R = lire(d); print('=====', d, len(R), 'voitures,', max(x[-1]['t'] for x in R.values()), 's')
    j = open(os.path.join(d, 'essai_ia_journal.log'), encoding='utf8', errors='replace').read()
    print('chocs entre voitures', len(re.findall(r'choc \d+ avec \d', j)), 'murs', j.count('avec mur')); print('\n'.join(j.splitlines()[-1:]))
    # depassements : ordre reel sur la piste, tenu 3 s, hors stands et hors arrivee
    prog = {i: [(p['tour'] + p['s'], p) for p in l] for i, l in R.items()}
    n, dep = min(map(len, prog.values())), 0
    for a in prog:
        for b in prog:
            if a >= b: continue
            sens = None; depuis = 0
            for k in range(n):
                if prog[a][k][1]['etat'] & 3 or prog[b][k][1]['etat'] & 3 or prog[a][k][1]['t'] < 35: continue
                s = prog[a][k][0] > prog[b][k][0]
                depuis = depuis + 1 if s == (sens if sens is not None else s) else depuis
                if sens is None: sens = s
                elif s != sens:
                    if all((prog[a][m][0] > prog[b][m][0]) == s for m in range(k, min(n, k + 6))): dep += 1; sens = s
    print('changements de position sur la piste apres 35 s :', dep)
    ref = collections.defaultdict(list)
    for l in R.values():
        for p in l:
            if p['t'] > 40 and not p['etat'] & 3: ref[int(p['s'] * 100)].append(p['v'])
    med = {k: sorted(v)[len(v) // 2] for k, v in ref.items()}
    for i, l in sorted(R.items()):
        dans = False
        for k, p in enumerate(l):
            lent = p['t'] > 40 and not p['etat'] & 3 and p['v'] < 0.35 * med.get(int(p['s'] * 100), 0)
            if lent and not dans:
                av = l[max(0, k - 6):k + 4]
                print('LENTE voiture %d t=%.0f s=%.3f' % (i, p['t'], p['s']), ' | '.join('%.0f km/h lat%.0f %s off%.1f p%.1f g%s f%.1f %s' % (q['v'], q['lx'], q['mode'][:3], q['off'], q['prud'], q['coupe'], q['frein'], 'HORS' if q['etat'] & 4 else '') for q in av))
            dans = lent
    print('sorties de piste (4 roues) :', sum(1 for l in R.values() for a, b in zip(l, l[1:]) if b['etat'] & 4 and not a['etat'] & 4))
    tours = collections.defaultdict(list)
    for i, l in R.items():
        t0 = None
        for a, b in zip(l, l[1:]):
            if b['tour'] > a['tour']:
                if t0: tours[i].append(b['t'] - t0)
                t0 = b['t']
    print('meilleur tour', min(min(v) for v in tours.values() if v), 'median', sorted(x for v in tours.values() for x in v)[sum(map(len, tours.values())) // 2])
