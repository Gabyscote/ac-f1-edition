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
    u('DRS', 'DRS, aile mobile'), // une touche d'origine : bien des voitures l'ont sans l'annoncer dans leur fichier
    u('GLANCEBACK', 'Regarder derrière'),
    { id: 'regard', nom: 'Regarder sur le côté', touches: [{ sect: 'GLANCELEFT', t: '◂' }, { sect: 'GLANCERIGHT', t: '▸' }] },
    u('ACTION_CHANGE_CAMERA', 'Changer de caméra'),
    u('__CM_PAUSE', 'Pause'),
    u('ACTION_HEADLIGHTS', 'Phares'),
    u('ACTION_HEADLIGHTS_FLASH', 'Appel de phares'),
    u('ACTION_HORN', 'Klaxon'),
    u('HANDBRAKE', 'Frein à main'),
    u('__CM_TO_PITS', 'Retour au stand'),
    u('__CM_SETUP_CAR', 'Réglages de la voiture au stand'),
  ] },
];
// voitures sans liste a elles
const COURANTES = [
  u('KERS', 'Dépassement (KERS, ERS)'),
  paire('BALANCE', 'Répartition de freinage', 'BALANCEDN', 'BALANCEUP', 'Vers l\'arrière ou vers l\'avant'),
  paire('TC', 'Antipatinage (TC)', 'TCDN', 'TCUP'), paire('ABS', 'ABS', 'ABSDN', 'ABSUP'),
  paire('ENGINE_BRAKE', 'Frein moteur', 'ENGINE_BRAKE_DN', 'ENGINE_BRAKE_UP'),
  paire('MGUK_DELIVERY', 'Déploiement de l\'énergie', 'MGUK_DELIVERY_DN', 'MGUK_DELIVERY_UP'),
  paire('MGUK_RECOVERY', 'Récupération de l\'énergie', 'MGUK_RECOVERY_DN', 'MGUK_RECOVERY_UP'),
  u('MGUH_MODE', 'Mode du MGU-H'), paire('TURBO', 'Pression du turbo', 'TURBODN', 'TURBOUP'),
  paire('__EXT_TC2', 'Antipatinage 2', '__EXT_TC2_DOWN', '__EXT_TC2_UP'),
  u('__EXT_PIT_LIMITER', 'Limiteur des stands'), u('__EXT_ENGINEMAP_UP', 'Cartographie moteur suivante'), u('__EXT_GEAR_NEUTRAL', 'Point mort'),
  paire('__EXT_WIPERS', 'Essuie-glaces', '__EXT_WIPERS_LESS', '__EXT_WIPERS_MORE'),
];

// Une fonction, un nom et une seule ligne, meme si chaque voiture l'appelle autrement. Cle : section sans prefixe, sans - ni + et sans « _ » (touches.js : cle).
const FAMILLES = {
  DRS: ['STRAIGHTMODE', 'SM'], KERS: ['KERSOVERTAKE', 'OVERTAKE', 'OVERTAKE2026'], BOOST: ['BOOST2026'], BALANCE: ['BRAKEBIAS', 'BRAKEBIASCOARSE', 'FEBIAS'],
  MGUKDELIVERY: ['DEPLOYMENTSTRAT', 'ENERGYSTRATEGY'], MGUKRECOVERY: ['RECOVERYSELECTION', 'REGENLEVEL'], ENGINEBRAKE: ['ENGINEBRAKEMAPS'], GEAR: [], BRAKEMAGIC: ['BRAKEMAGICBIAS'],
  THROTTLEMAP: ['PEDALMAP'], DIFFEXIT: ['DIFFEXITHISPD'], BRAKEMIGRATION: ['BMIG', 'FEBRAKEMIGRATION'], BRAKEMIGRATIONRAMP: ['FEBRAKEMIGRATIONRAMP'], DISPLAYPAGE: ['MFDPAGE', 'RACELOGICPAGE'], MFDBRIGHTNESS: ['DISPLAYBRIGHTNESS', 'RACELOGICBRIGHTNESS'], STINTLAPS: ['TARGETLAPCOUNT'], TARGETLAPTIME: ['TARGETLAPTIMES'],
};
const LIBELLES = {
  PITLIMITER: 'Limiteur des stands', FFB: 'Force du volant', KEYBOARDCLUTCH: 'Embrayage', GEARNEUTRAL: 'Point mort', IGNITION: 'Contact', STARTER: 'Démarreur', BOOST: 'Boost', PUMODE: 'Mode moteur', KERSANTI: 'Couper l\'ERS', POWERTRAIN: 'Groupe motopropulseur',
  DISPLAYPAGE: 'Page de l\'écran du volant', INFOPAGE: 'Page d\'infos', MECHANICSPAGE: 'Page des mécaniciens', FEBIAS: 'Répartition de freinage (paliers)', RACELOGICPAGE: 'Page de l\'écran Race Logic', RACELOGICBRIGHTNESS: 'Luminosité de l\'écran Race Logic', RACELOGICSTYLE: 'Style de l\'écran Race Logic', LEDBRIGHTNESS: 'Luminosité des LED', MFDBRIGHTNESS: 'Luminosité de l\'écran', RSSSETTINGSSWITCH: 'Réglages RSS',
  BRAKEMIGRATION: 'Migration du freinage', BRAKEMIGRATIONRAMP: 'Migration : point de départ', BRAKEMAGIC: 'Brake magic (chauffe des freins)', BRAKEBIASCOARSE: 'Répartition de freinage (gros crans)', BRAKEBIASFINE: 'Répartition de freinage (fine)', BRAKINGLEVEL: 'Puissance de freinage',
  WIPERS: 'Essuie-glaces', WIPERSOFF: 'Essuie-glaces : arrêt', LOWBEAM: 'Feux de croisement ou de route', TURNSIGNAL: 'Clignotants', TURNSIGNALLEFT: 'Clignotants', TURNSIGNALRIGHT: 'Clignotants', HAZARDS: 'Feux de détresse', ARBFRONT: 'Barre antiroulis avant', ARBREAR: 'Barre antiroulis arrière',
  THROTTLEMAP: 'Réponse de l\'accélérateur', ENGINEMAP: 'Cartographie moteur', ENGINEMAPUP: 'Cartographie moteur suivante', TORQUEMAP: 'Couple du moteur', GRIPLEVEL: 'Niveau d\'adhérence', TORQUESPLIT: 'Répartition du couple', KERSFRONTMOTORACTIVE: 'Moteur électrique avant',
  DIFFENTRY: 'Différentiel : entrée de virage', DIFFMID: 'Différentiel : milieu de virage', DIFFEXIT: 'Différentiel : sortie de virage', DIFFADJUSTMODE: 'Différentiel : phase à régler', DIFFHISPD: 'Différentiel : grande vitesse', DIFFPRELOAD: 'Différentiel : précharge', DIFFMODE: 'Différentiel : mode', DIFFPRESET: 'Différentiel : préréglage',
  TC2: 'Antipatinage 2', TCTARGETSLIP: 'Antipatinage : glisse', TCCUTOFFMAP: 'Antipatinage : coupure', TCLAT: 'Antipatinage : latéral', TCLONG: 'Antipatinage : longitudinal', TCFINEPICKUP: 'Antipatinage : remise des gaz', TCFINEEXIT: 'Antipatinage : sortie de virage',
  SPEEDLIMITER: 'Limiteur de vitesse', CONSTANTSPEEDLIMITER: 'Vitesse constante', LAUNCHCONTROL: 'Aide au départ', STARTPROC: 'Procédure de départ', FELAUNCHHOLD: 'Départ : maintien', TARGETLAPTIME: 'Temps au tour visé', STINTLAPS: 'Tours du relais', FUELRESET: 'Remettre le carburant à zéro', QS1: 'Raccourci 1', QS2: 'Raccourci 2',
  FEPOWERMODE: 'Mode attaque', FEATTACKFREEZE: 'Figer le temps d\'attaque', FEATTACKSPLIT: 'Partage du temps d\'attaque', FEPRESET: 'Préréglage de conduite', FEDRIVEBAL: 'Équilibre avant, arrière', FEBOOSTLEVEL: 'Pit Boost : quantité', FEBOOSTCANCEL: 'Pit Boost : débrancher', FEREGENFRONT: 'Récupération avant', FEREGENREAR: 'Récupération arrière', FELIFTREC: 'Récupération au lever de pied',
  SUPERCLIPPING: 'Super clipping manuel', CHARGE: 'Mode charge', SOCTARGET: 'Charge de batterie visée', ENERGYPROFILE: 'Profil d\'énergie', ENERGYLEARNING: 'Apprentissage de l\'énergie', RELEARNDEL: 'Réapprendre la cible', RELEARNTRACK: 'Réapprendre le circuit', NODEPLOY: 'Ne pas déployer', FRONTFLAPANGLE: 'Angle de l\'aileron avant',
  CAMERAWOBBLE: 'Tremblement de la caméra', ALTERNATECAMERA: 'Autre caméra', ALTERNATECAMERAACTION: 'Autre caméra : action', ENGINEERUP: 'Page ingénieur : haut', ENGINEERDOWN: 'Page ingénieur : bas', ENGINEERNEXT: 'Page ingénieur : valider', ENGINEERPREVIOUS: 'Page ingénieur : fermer',
};
// feux et accessoires (__EXT_LIGHT_A a G) : la meme section sert a autre chose d'une voiture a l'autre, seul le nom du fichier compte. nom anglais : [cle, nom]
const ACCESSOIRES = {
  'ignition': ['IGNITION'], 'ignition/wheel attach': ['IGNITION'], 'starter': ['STARTER'], 'mfd page': ['DISPLAYPAGE'], 'display page': ['DISPLAYPAGE'], 'rain light': ['PLUIE', 'Feu de pluie'], 'rainlight': ['PLUIE', 'Feu de pluie'], 'open doors': ['PORTES', 'Ouvrir les portes'], 'open hood/trunk': ['CAPOT', 'Ouvrir le capot'],
  'interior light': ['LUMIERE', 'Lumière intérieure'], 'page up': ['PAGEPLUS', 'Page suivante'], 'page down': ['PAGEMOINS', 'Page précédente'], 'visor': ['VISIERE', 'Visière'], 'display screens': ['ECRANS', 'Écrans'], 'endurance lights': ['FEUXENDU', 'Feux d\'endurance'], 'medical lights': ['FEUXMED', 'Feux médicaux'], 'identification lights': ['FEUXID', 'Feux d\'identification'], 'steering wheel lights': ['LUMVOLANT', 'Lumières du volant'],
};
// ordre de la page : ce qui sert a chaque course, puis ce qui se regle en course ; tout le reste va dans « Utiles »
const DE_BASE = ['GEAR', 'DRS', 'KERS', 'BALANCE', 'PITLIMITER', 'gaby.f1e/Retour en arriere', 'gaby.f1e/Parler a Bono', 'GLANCEBACK', 'ACTIONCHANGECAMERA', 'CMPAUSE'];
const IMPORTANTES = ['TC', 'ABS', 'MGUKDELIVERY', 'MGUKRECOVERY', 'PUMODE', 'ENGINEBRAKE', 'BOOST', 'IGNITION', 'STARTER', 'ACTIONHEADLIGHTS', 'AC F1 Edition/Menu : ouvrir - fermer'];
// « Utiles » : [titre, cles] ; la premiere qui convient, sinon les reglages de la voiture
const THEMES = [
  ['Musique', /Musique/], ['Menus et équipier', /^gaby\.|^AC F1 Edition|^cmrt/],
  ['Jeu', /^(HANDBRAKE|CM|GLANCE|FFB|KEYBOARDCLUTCH|GEARNEUTRAL|CAMERA|ALTERNATECAMERA)/],
  ['Feux et écran', /LIGHT|WIPER|HAZARD|TURNSIGNAL|BEAM|BRIGHTNESS|PAGE|HORN|RACELOGIC|RSSSETTINGS|^(PLUIE|PORTES|CAPOT|LUMIERE|LUMVOLANT|VISIERE|ECRANS|FEUX|ENGINEER)/],
];
module.exports = { GLOBALES, COURANTES, FAMILLES, LIBELLES, ACCESSOIRES, DE_BASE, IMPORTANTES, THEMES };
