'use strict';
// Actions proposees dans la page « Touches ». sect : section de controls.ini ; t : libelle de la touche quand l'action en a plusieurs ;
// defaut : touche du clavier donnee par l'appli tant que la section n'existe pas (code Windows).
const u = (id, nom, aide, defaut) => ({ id, nom, aide, touches: [Object.assign({ sect: id, t: '' }, defaut ? { defaut } : {})] });
const paire = (id, nom, moins, plus, aide) => ({ id, nom, aide, touches: [{ sect: moins, t: '−' }, { sect: plus, t: '+' }] });
const ordre = l => u('gaby.f1e/Ordre coequipier - ' + l, 'Ordre au coéquipier : ' + l);

const GLOBALES = [
  { titre: 'Fonctions du launcher', actions: [
    u('gaby.f1e/Retour en arriere', 'Retour en arrière', 'Fige la course et remonte le temps, puis fait repartir', 0x4A),
    u('gaby.f1e/Terminer la course', 'Terminer la course', 'Après l\'arrivée, à garder enfoncée : cinématique, voiture garée, classement final. Sans bouton, celui du retour en arrière marche aussi', 0x0D),
    u('gaby.f1e/Parler a Bono', 'Parler à ton ingénieur', 'À garder enfoncée pendant que tu parles'),
    u('AC F1 Edition/Menu : ouvrir - fermer', 'Menu en course : ouvrir, fermer'),
    u('AC F1 Edition/Menu : valider', 'Menu en course : valider'),
    { id: 'menu-croix', nom: 'Menu en course : se déplacer', touches: [['gauche', '◂'], ['haut', '▴'], ['bas', '▾'], ['droite', '▸']].map(([d, t]) => ({ sect: 'AC F1 Edition/Menu : ' + d, t })) },
    u('cmrt.complete/Tyres Info Panel Toggle', 'Affichage : panneau des pneus'),
    u('cmrt.complete/Leaderboard Extended Toggle', 'Affichage : classement détaillé'),
    ...['Laisse passer', 'Garde ta position', 'N\'attaque pas', 'Augmente le rythme', 'Attaque', 'Course libre'].map(ordre),
  ] },
  { titre: 'Ta musique', actions: [ // lecteur.lua
    u('gaby.f1e/Musique precedente', 'Morceau précédent', 'Spotify, Apple Music, YouTube Music : l\'appli qui joue en ce moment'),
    u('gaby.f1e/Musique pause', 'Lecture, pause'),
    u('gaby.f1e/Musique suivante', 'Morceau suivant'),
    paire('musique-son', 'Son de la musique', 'gaby.f1e/Musique moins fort', 'gaby.f1e/Musique plus fort', 'La musique seulement, pas le jeu. Reste appuyé pour continuer'),
  ] },
  { titre: 'Conduite et jeu', actions: [
    { id: 'rapports', nom: 'Changer de rapport', touches: [{ sect: 'GEARDN', t: '−' }, { sect: 'GEARUP', t: '+' }] },
    u('HANDBRAKE', 'Frein à main'),
    u('__CM_PAUSE', 'Pause'),
    u('__CM_TO_PITS', 'Retour au stand'),
    u('__CM_SETUP_CAR', 'Réglages de la voiture au stand'),
    { id: 'regard', nom: 'Regarder', touches: [{ sect: 'GLANCELEFT', t: 'gauche' }, { sect: 'GLANCEBACK', t: 'derrière' }, { sect: 'GLANCERIGHT', t: 'droite' }] },
    u('ACTION_CHANGE_CAMERA', 'Changer de caméra'),
    u('ACTION_HORN', 'Klaxon'),
    { id: 'phares', nom: 'Phares', touches: [{ sect: 'ACTION_HEADLIGHTS', t: 'allumer' }, { sect: 'ACTION_HEADLIGHTS_FLASH', t: 'appel' }] },
  ] },
];
// voitures sans liste a elles
const COURANTES = [
  u('DRS', 'DRS'), u('KERS', 'KERS ou dépassement'),
  paire('BALANCE', 'Répartition de freinage', 'BALANCEDN', 'BALANCEUP', 'Vers l\'arrière ou vers l\'avant'),
  paire('TC', 'Antipatinage (TC)', 'TCDN', 'TCUP'), paire('ABS', 'ABS', 'ABSDN', 'ABSUP'),
  paire('ENGINE_BRAKE', 'Frein moteur', 'ENGINE_BRAKE_DN', 'ENGINE_BRAKE_UP'),
  paire('MGUK_DELIVERY', 'Déploiement de l\'énergie', 'MGUK_DELIVERY_DN', 'MGUK_DELIVERY_UP'),
  paire('MGUK_RECOVERY', 'Récupération de l\'énergie', 'MGUK_RECOVERY_DN', 'MGUK_RECOVERY_UP'),
  u('MGUH_MODE', 'Mode du MGU-H'), paire('TURBO', 'Pression du turbo', 'TURBODN', 'TURBOUP'),
  paire('__EXT_TC2', 'Antipatinage 2', '__EXT_TC2_DOWN', '__EXT_TC2_UP'),
  u('__EXT_PIT_LIMITER', 'Limiteur des stands'), u('__EXT_ENGINEMAP_UP', 'Cartographie moteur'), u('__EXT_GEAR_NEUTRAL', 'Point mort'),
  paire('__EXT_WIPERS', 'Essuie-glaces', '__EXT_WIPERS_LESS', '__EXT_WIPERS_MORE'),
];
// noms anglais des fichiers ext_car_controls.ini ; un nom absent d'ici s'affiche tel quel
const NOMS = {
  'ignition': 'Contact', 'starter': 'Démarreur', 'open rss settings': 'Réglages RSS', 'brake bias': 'Répartition de freinage', 'brake bias coarse': 'Répartition de freinage (gros crans)', 'brake bias fine': 'Répartition de freinage (fin)',
  'brake migration': 'Migration du freinage', 'bmig ramp point': 'Migration : point de départ', 'brake magic': 'Brake magic (chauffe des freins)', 'brake warming': 'Chauffe des freins',
  'diff entry': 'Différentiel : entrée de virage', 'diff mid': 'Différentiel : milieu de virage', 'diff exit': 'Différentiel : sortie de virage', 'diff hispd': 'Différentiel : grande vitesse', 'diff mode': 'Différentiel : mode', 'diff preload': 'Différentiel : précharge',
  'engine brake': 'Frein moteur', 'throttle map': 'Réponse de l\'accélérateur', 'pedal map': 'Réponse de la pédale', 'torque map': 'Couple du moteur', 'engine map': 'Cartographie moteur',
  'deployment strategy': 'Déploiement de l\'énergie', 'pu mode': 'Mode moteur', 'ers overtake': 'Dépassement (ERS)', 'ers anti': 'Couper l\'ERS', 'boost': 'Boost', 'overtake': 'Dépassement', 'straight mode': 'Mode ligne droite',
  'energy strategy': 'Stratégie d\'énergie', 'energy profile': 'Profil d\'énergie', 'recovery': 'Récupération de l\'énergie', 'soc target': 'Charge de batterie visée', 'no deploy': 'Ne pas déployer', 'regen level': 'Niveau de régénération', 'torque split': 'Répartition du couple',
  'tc slip': 'Antipatinage : glisse', 'tc cut': 'Antipatinage : coupure', 'tc lat': 'Antipatinage : latéral', 'tc long': 'Antipatinage : longitudinal', 'traction control': 'Antipatinage (TC)', 'arb front': 'Barre antiroulis avant', 'arb rear': 'Barre antiroulis arrière',
  'mfd page': 'Page de l\'écran du volant', 'display page': 'Page de l\'écran du volant', 'mfd brightness': 'Luminosité de l\'écran', 'led brightness': 'Luminosité des LED', 'launch control': 'Aide au départ', 'attack mode': 'Mode attaque',
  'quick switch 1': 'Raccourci 1', 'quick switch 2': 'Raccourci 2', 'target lap time': 'Temps au tour visé', 'stint laps': 'Tours du relais', 'pit limiter': 'Limiteur des stands', 'wipers': 'Essuie-glaces', 'headlights': 'Phares', 'horn': 'Klaxon',
};
module.exports = { GLOBALES, COURANTES, NOMS };
