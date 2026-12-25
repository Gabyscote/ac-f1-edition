'use strict';
// Circuits F1 : infos reelles + pistes AC candidates (dans l'ordre de preference)
// tracks: [piste AC, layout ('' = racine, null = auto), annee min, annee max]
// tz: decalage UTC hors heure d'ete, dst: 'eu' | 'us' | 'au' | null
// hour: heure locale du depart de la course (par defaut), rain: probabilite de pluie
const C = {
  bahrain: { name: 'Bahreïn', gp: 'Grand Prix de Bahreïn', country: 'Bahreïn', flag: 'bh', lat: 26.0325, lon: 50.5106, tz: 3, dst: null, hour: 15, night: { from: 2014, hour: 18 }, rain: 0, km: 5.412,
    tracks: [['fn_bahrain', 'endurance', 2010, 2010], ['fn_bahrain', 'bahrain_f1_2025'], ['fn_bahrain', 'gp']] },
  sakhir: { name: 'Sakhir', gp: 'Grand Prix de Sakhir', country: 'Bahreïn', flag: 'bh', lat: 26.0325, lon: 50.5106, tz: 3, dst: null, hour: 20, rain: 0, km: 3.543,
    tracks: [['fn_bahrain', 'outer']] },
  jeddah: { name: 'Djeddah', gp: "Grand Prix d'Arabie saoudite", country: 'Arabie saoudite', flag: 'sa', lat: 21.6319, lon: 39.1044, tz: 3, dst: null, hour: 20, rain: 0, km: 6.174,
    tracks: [['jeddah_2021_chq', 'jeddah_f1_2025'], ['jeddah_2021_chq', '']] },
  melbourne: { name: 'Melbourne', gp: "Grand Prix d'Australie", country: 'Australie', flag: 'au', lat: -37.8497, lon: 144.968, tz: 10, dst: 'au', hour: 15, rain: 0.1, km: 5.278,
    tracks: [['fn_albertpark', 'layout_f1_2026', 2026], ['melbourne', 'layout_f1_2025', 2025], ['melbourne', 'melbourne22', 2022], ['melbourne', 'melbourne_2019', null, 2021], ['melbourne', null], ['fn_albertpark', null]] },
  sepang: { name: 'Sepang', gp: 'Grand Prix de Malaisie', country: 'Malaisie', flag: 'my', lat: 2.7608, lon: 101.7381, tz: 8, dst: null, hour: 15, rain: 0.3, km: 5.543,
    tracks: [['acu_sepang', 'layout_f1_2017', null, 2017], ['chq_sepang', 'layout_f1_2026', 2025], ['acu_sepang', 'layout_f1_2024'], ['chq_sepang', null], ['acu_sepang', null]] },
  shanghai: { name: 'Shanghai', gp: 'Grand Prix de Chine', country: 'Chine', flag: 'cn', lat: 31.3389, lon: 121.2197, tz: 8, dst: null, hour: 15, rain: 0.15, km: 5.451,
    tracks: [['shanghai_v2_25', 'layout_f1_2026', 2026], ['shanghai_v2', 'layout_f1_2025'], ['shanghai_v2_25', 'layout_f1_2026'], ['shanghai_v2', 'gp']] },
  suzuka: { name: 'Suzuka', gp: 'Grand Prix du Japon', country: 'Japon', flag: 'jp', lat: 34.8431, lon: 136.541, tz: 9, dst: null, hour: 14, rain: 0.2, km: 5.807,
    tracks: [['rt_suzuka', 'layout_f1_2026', 2026], ['rt_suzuka', 'layout_f1_2025'], ['rt_suzuka', 'suzukagp']] },
  fuji: { name: 'Fuji', gp: 'Grand Prix du Japon', country: 'Japon', flag: 'jp', lat: 35.3717, lon: 138.9256, tz: 9, dst: null, hour: 13, rain: 0.4, km: 4.563,
    tracks: [['fuji', null], ['ks_fuji', null], ['fuji_speedway', null]] },
  miami: { name: 'Miami', gp: 'Grand Prix de Miami', country: 'États-Unis', flag: 'us', lat: 25.958, lon: -80.2389, tz: -5, dst: 'us', hour: 16, rain: 0.1, km: 5.412,
    tracks: [['miami_f1', 'layout_f1_2026', 2026], ['miami_f1', 'layout_f1_2025'], ['miami_f1', '']] },
  imola: { name: 'Imola', gp: "Grand Prix d'Émilie-Romagne", country: 'Italie', flag: 'it', lat: 44.3439, lon: 11.7167, tz: 1, dst: 'eu', hour: 15, rain: 0.2, km: 4.909,
    tracks: [['fn_imola', 'imola_f1_2025'], ['fn_imola', ''], ['imola', '']] },
  monaco: { name: 'Monaco', gp: 'Grand Prix de Monaco', country: 'Monaco', flag: 'mc', lat: 43.7347, lon: 7.4206, tz: 1, dst: 'eu', hour: 15, rain: 0.1, km: 3.337, distKm: 260,
    tracks: [['monaco_2020', 'monaco_f1_2025'], ['monaco_2020', '']] },
  barcelona: { name: 'Barcelone', gp: "Grand Prix d'Espagne", country: 'Espagne', flag: 'es', lat: 41.57, lon: 2.2611, tz: 1, dst: 'eu', hour: 15, rain: 0.05, km: 4.657,
    tracks: [['fn_barcelona', 'layout_gp_2026_fnr', 2026], ['fn_barcelona', 'layout_gp_2025_fnr', 2023], ['ks_barcelona', 'layout_gp', null, 2022], ['fn_barcelona', 'barcelona_gp_2023', null, 2022], ['fn_barcelona', 'layout_gp_2025_fnr'], ['ks_barcelona', 'layout_moto_fa_2026']] },
  madrid: { name: 'Madrid', gp: "Grand Prix d'Espagne", country: 'Espagne', flag: 'es', lat: 40.47, lon: -3.61, tz: 1, dst: 'eu', hour: 15, rain: 0.05, km: 5.47,
    tracks: [['madring', null], ['madrid', null], ['madrid_2026', null]] },
  montreal: { name: 'Montréal', gp: 'Grand Prix du Canada', country: 'Canada', flag: 'ca', lat: 45.5, lon: -73.5228, tz: -5, dst: 'us', hour: 14, rain: 0.15, km: 4.361,
    tracks: [['montreal', 'montreal_f1_2026', 2026], ['montreal', 'montreal_f1_2025'], ['montreal', '']] },
  austria: { name: 'Spielberg', gp: "Grand Prix d'Autriche", country: 'Autriche', flag: 'at', lat: 47.2197, lon: 14.7647, tz: 1, dst: 'eu', hour: 15, rain: 0.2, km: 4.318,
    tracks: [['fn_redbullring', 'austria_f1_2025'], ['fn_redbullring', 'layout_gp'], ['ks_red_bull_ring', 'layout_gp']] },
  styria: { name: 'Spielberg', gp: 'Grand Prix de Styrie', country: 'Autriche', flag: 'at', alias: 'austria' },
  silverstone: { name: 'Silverstone', gp: 'Grand Prix de Grande-Bretagne', country: 'Royaume-Uni', flag: 'gb', lat: 52.0786, lon: -1.0169, tz: 0, dst: 'eu', hour: 15, rain: 0.25, km: 5.891,
    tracks: [['ks_silverstone', 'silverstone_f1_2026', 2026], ['ks_silverstone', 'silverstone_f1_2025'], ['ks_silverstone', 'gp']] },
  silverstone70: { name: 'Silverstone', gp: 'Grand Prix du 70e anniversaire', country: 'Royaume-Uni', flag: 'gb', alias: 'silverstone' },
  hungaroring: { name: 'Hungaroring', gp: 'Grand Prix de Hongrie', country: 'Hongrie', flag: 'hu', lat: 47.5789, lon: 19.2486, tz: 1, dst: 'eu', hour: 15, rain: 0.15, km: 4.381,
    tracks: [['fn_hungaroring', 'layout_f1_2025'], ['fn_hungaroring', '']] },
  spa: { name: 'Spa-Francorchamps', gp: 'Grand Prix de Belgique', country: 'Belgique', flag: 'be', lat: 50.4372, lon: 5.9714, tz: 1, dst: 'eu', hour: 15, rain: 0.35, km: 7.004,
    tracks: [['spa', 'layout_f1_2025'], ['spa', '2022'], ['spa', '']] },
  zandvoort: { name: 'Zandvoort', gp: 'Grand Prix des Pays-Bas', country: 'Pays-Bas', flag: 'nl', lat: 52.3888, lon: 4.5409, tz: 1, dst: 'eu', hour: 15, rain: 0.2, km: 4.259,
    tracks: [['zandvoort2023', 'layout_f1_2025'], ['zandvoort2023', '2023'], ['ks_zandvoort', '']] },
  monza: { name: 'Monza', gp: "Grand Prix d'Italie", country: 'Italie', flag: 'it', lat: 45.6156, lon: 9.2811, tz: 1, dst: 'eu', hour: 15, rain: 0.1, km: 5.793,
    tracks: [['monza', '']] }, // Monza d'origine (Kunos) : fn_monza bloque les IA au garage, monza_f1_2025 provoque des carambolages et des IA qui partent de travers au depart
  baku: { name: 'Bakou', gp: "Grand Prix d'Azerbaïdjan", country: 'Azerbaïdjan', flag: 'az', lat: 40.3725, lon: 49.8533, tz: 4, dst: null, hour: 15, rain: 0.02, km: 6.003,
    tracks: [['baku_2022', 'layout_f1_2025'], ['baku_2022', '']] },
  singapore: { name: 'Singapour', gp: 'Grand Prix de Singapour', country: 'Singapour', flag: 'sg', lat: 1.2914, lon: 103.864, tz: 8, dst: null, hour: 20, rain: 0.15, km: 4.940, distKm: 300,
    tracks: [['singapore_2020', 'layout_f1_2025', 2023], ['singapore_2020', '', null, 2022], ['singapore_2020', null]] },
  cota: { name: 'Austin', gp: 'Grand Prix des États-Unis', country: 'États-Unis', flag: 'us', lat: 30.1328, lon: -97.6411, tz: -6, dst: 'us', hour: 14, rain: 0.05, km: 5.513,
    tracks: [['cota_2022', 'layout_f1_2025'], ['cota_2022', 'f1']] },
  indianapolis: { name: 'Indianapolis', gp: 'Grand Prix des États-Unis', country: 'États-Unis', flag: 'us', lat: 39.795, lon: -86.2347, tz: -5, dst: 'us', hour: 13, rain: 0.05, km: 4.192,
    tracks: [['indianapolis', null], ['indianapolis_gp', null], ['rt_indianapolis', null]] },
  mexico: { name: 'Mexico', gp: 'Grand Prix de Mexico', country: 'Mexique', flag: 'mx', lat: 19.4042, lon: -99.0907, tz: -6, dst: null, hour: 14, rain: 0.05, km: 4.304,
    tracks: [['acu_mexico_2021', 'layout_f1_2025'], ['acu_mexico_2021', '']] },
  interlagos: { name: 'Interlagos', gp: 'Grand Prix du Brésil', country: 'Brésil', flag: 'br', lat: -23.7036, lon: -46.6997, tz: -3, dst: null, hour: 14, rain: 0.3, km: 4.309,
    tracks: [['vhe_interlagos', 'layout_f1_2025', 2025], ['vhe_interlagos', 'layout_f1_2024', 2021], ['vhe_interlagos', 'gp']] },
  lasvegas: { name: 'Las Vegas', gp: 'Grand Prix de Las Vegas', country: 'États-Unis', flag: 'us', lat: 36.1147, lon: -115.173, tz: -8, dst: 'us', hour: 22, rain: 0, km: 6.201,
    tracks: [['lasvegas23', 'layout_f1_2024'], ['lasvegas23', '']] },
  losail: { name: 'Lusail', gp: 'Grand Prix du Qatar', country: 'Qatar', flag: 'qa', lat: 25.49, lon: 51.4542, tz: 3, dst: null, hour: 19, rain: 0, km: 5.419,
    tracks: [['fn_losail', ''], ['fn_losail', null]] },
  abudhabi: { name: 'Yas Marina', gp: "Grand Prix d'Abou Dabi", country: 'Émirats arabes unis', flag: 'ae', lat: 24.4672, lon: 54.6031, tz: 4, dst: null, hour: 17, rain: 0, km: 5.281,
    tracks: [['chq_abu_dhabi_2024', 'layout_f1_2025', 2025], ['abu_dhabi_2021_chq', 'layout_f1_2025', 2025], ['abu_dhabi_2021_chq', 'layout_f1_2024', 2021], ['abu_dhabi_2021_chq', ''], ['chq_abu_dhabi_2024', '']] },
  istanbul: { name: 'Istanbul', gp: 'Grand Prix de Turquie', country: 'Turquie', flag: 'tr', lat: 40.9517, lon: 29.405, tz: 3, dst: null, hour: 15, rain: 0.1, km: 5.338,
    tracks: [['istanbul_park', 'layout_f1_2023'], ['istanbul_park', '1']] },
  hockenheim: { name: 'Hockenheim', gp: "Grand Prix d'Allemagne", country: 'Allemagne', flag: 'de', lat: 49.3278, lon: 8.5656, tz: 1, dst: 'eu', hour: 14, rain: 0.15, km: 4.574,
    tracks: [['vhe_hockenheim', 'layout_f1_2024'], ['vhe_hockenheim', 'gp']] },
  nurburgring: { name: 'Nürburgring', gp: "Grand Prix d'Europe", country: 'Allemagne', flag: 'de', lat: 50.3356, lon: 6.9475, tz: 1, dst: 'eu', hour: 14, rain: 0.3, km: 5.148,
    tracks: [['ks_nurburgring', 'layout_f1_2023'], ['ks_nurburgring', 'layout_gp_a']] },
  sochi: { name: 'Sotchi', gp: 'Grand Prix de Russie', country: 'Russie', flag: 'ru', lat: 43.4057, lon: 39.9578, tz: 3, dst: null, hour: 14, rain: 0.05, km: 5.848,
    tracks: [['sochi_autodrom', 'layout_race'], ['sochi_autodrom', 'layout_race_50']] },
  portimao: { name: 'Portimão', gp: 'Grand Prix du Portugal', country: 'Portugal', flag: 'pt', lat: 37.227, lon: -8.6267, tz: 0, dst: 'eu', hour: 14, rain: 0.05, km: 4.653,
    tracks: [['algarve_portimao_2023', 'layout_f1_2021', null, 2022], ['algarve_portimao_2023', 'layout_f1_2020', null, 2020], ['algarve_portimao_2023', 'layout_f1_2025'], ['algarve_portimao_2023', '']] },
  mugello: { name: 'Mugello', gp: 'Grand Prix de Toscane', country: 'Italie', flag: 'it', lat: 43.9975, lon: 11.3719, tz: 1, dst: 'eu', hour: 15, rain: 0.05, km: 5.245,
    tracks: [['mugello', '']] },
  magnycours: { name: 'Magny-Cours', gp: 'Grand Prix de France', country: 'France', flag: 'fr', lat: 46.8642, lon: 3.1633, tz: 1, dst: 'eu', hour: 14, rain: 0.1, km: 4.411,
    tracks: [['fn_magnycours', ''], ['magnycours', null]] },
  paulricard: { name: 'Le Castellet', gp: 'Grand Prix de France', country: 'France', flag: 'fr', lat: 43.2506, lon: 5.7917, tz: 1, dst: 'eu', hour: 15, rain: 0.1, km: 5.842,
    tracks: [['paul_ricard', null], ['paulricard', null], ['acu_paul_ricard', null], ['ks_paul_ricard', null]] },
  valencia: { name: 'Valence', gp: "Grand Prix d'Europe", country: 'Espagne', flag: 'es', lat: 39.4589, lon: -0.3317, tz: 1, dst: 'eu', hour: 14, rain: 0.02, km: 5.419,
    tracks: [['valencia_street', null], ['valencia_street_circuit', null]] },
  korea: { name: 'Yeongam', gp: 'Grand Prix de Corée', country: 'Corée du Sud', flag: 'kr', lat: 34.7333, lon: 126.4167, tz: 9, dst: null, hour: 15, rain: 0.1, km: 5.615,
    tracks: [['korea', null], ['yeongam', null], ['korea_international_circuit', null]] },
  india: { name: 'Buddh', gp: "Grand Prix d'Inde", country: 'Inde', flag: 'in', lat: 28.3487, lon: 77.5331, tz: 5.5, dst: null, hour: 15, rain: 0, km: 5.125,
    tracks: [['buddh', null], ['india', null], ['buddh_international_circuit', null]] },
  // circuits hors F1 (autres championnats de monoplaces)
  lagunaseca: { name: 'Laguna Seca', gp: 'Grand Prix de Monterey', country: 'États-Unis', flag: 'us', lat: 36.5844, lon: -121.7533, tz: -8, dst: 'us', hour: 13, rain: 0.05, km: 3.602, nonF1: true,
    tracks: [['fn_lagunaseca', ''], ['ks_laguna_seca', '']] },
  // ovales (IndyCar) : la voiture passe d'elle-meme en version ovale (ovales.js)
  daytona_oval: { name: 'Daytona, ovale', gp: 'Daytona sur l\'ovale', country: 'États-Unis', flag: 'us', lat: 29.1852, lon: -81.0705, tz: -5, dst: 'us', hour: 14, rain: 0.02, km: 4.023, nonF1: true, oval: true,
    tracks: [['jr_daytona_2026', 'oval'], ['rt_daytona', 'tri-oval']] },
  mexico_oval: { name: 'Mexico, ovale', gp: 'Mexico sur l\'ovale', country: 'Mexique', flag: 'mx', lat: 19.4042, lon: -99.0907, tz: -6, dst: null, hour: 14, rain: 0.02, km: 2.606, nonF1: true, oval: true,
    tracks: [['vrc_mexico', 'ov_layout']] },
  southstar: { name: 'South Star', gp: 'South Star, ovale', country: 'États-Unis', flag: 'us', lat: 33.4, lon: -86.0, tz: -6, dst: 'us', hour: 14, rain: 0.02, km: 2.35, nonF1: true, oval: true,
    tracks: [['vrc_southstar', 'day'], ['vrc_southstar', 'night']] },
  daytona: { name: 'Daytona', gp: 'Grand Prix de Daytona', country: 'États-Unis', flag: 'us', lat: 29.1852, lon: -81.0705, tz: -5, dst: 'us', hour: 14, rain: 0.15, km: 5.73, nonF1: true,
    tracks: [['jr_daytona_2026', 'road_course'], ['rt_daytona', 'sportscar'], ['rt_daytona', 'layout_imsa_2025']] },
  vallelunga: { name: 'Vallelunga', gp: 'Grand Prix de Rome', country: 'Italie', flag: 'it', lat: 42.159, lon: 12.37, tz: 1, dst: 'eu', hour: 14, rain: 0.15, km: 4.085, nonF1: true,
    tracks: [['ks_vallelunga', 'extended_circuit']] },
  lemans: { name: 'Le Mans Bugatti', gp: 'Grand Prix du Mans', country: 'France', flag: 'fr', lat: 47.9504, lon: 0.2146, tz: 1, dst: 'eu', hour: 14, rain: 0.25, km: 4.185, nonF1: true,
    tracks: [['bugatti_GPE2023', '']] },
  // Endurance : le grand circuit des 24 Heures (reconnu par son nom et sa longueur, quel que soit le mod)
  sarthe: { name: 'Circuit de la Sarthe', gp: '24 Heures du Mans', country: 'France', flag: 'fr', lat: 47.9504, lon: 0.2146, tz: 1, dst: 'eu', hour: 16, rain: 0.25, km: 13.626, nonF1: true,
    tracks: [] },
};

// Noms d'evenements speciaux (meme circuit, autre Grand Prix)
const EVENT_ALIASES = {
  styria: 'austria', silverstone70: 'silverstone', eifel: 'nurburgring', tuscany: 'mugello', emilia: 'imola',
  europe_baku: 'baku', europe_nurb: 'nurburgring', europe_val: 'valencia', germany_nurb: 'nurburgring',
};
const EVENT_NAMES = {
  styria: 'Grand Prix de Styrie', silverstone70: 'Grand Prix du 70e anniversaire', eifel: "Grand Prix de l'Eifel",
  tuscany: 'Grand Prix de Toscane', emilia: "Grand Prix d'Émilie-Romagne", sakhir: 'Grand Prix de Sakhir',
  europe_baku: "Grand Prix d'Europe", europe_nurb: "Grand Prix d'Europe", europe_val: "Grand Prix d'Europe",
  germany_nurb: "Grand Prix d'Allemagne", sanmarino: 'Grand Prix de Saint-Marin',
};

// Calendriers : 'circuit@MM-DD' ; suffixe '*' = week-end sprint
const CAL = {
  2007: 'melbourne@03-18 sepang@04-08 bahrain@04-15 barcelona@05-13 monaco@05-27 montreal@06-10 indianapolis@06-17 magnycours@07-01 silverstone@07-08 europe_nurb@07-22 hungaroring@08-05 istanbul@08-26 monza@09-09 spa@09-16 fuji@09-30 shanghai@10-07 interlagos@10-21',
  2008: 'melbourne@03-16 sepang@03-23 bahrain@04-06 barcelona@04-27 istanbul@05-11 monaco@05-25 montreal@06-08 magnycours@06-22 silverstone@07-06 hockenheim@07-20 hungaroring@08-03 europe_val@08-24 spa@09-07 monza@09-14 singapore@09-28 fuji@10-12 shanghai@10-19 interlagos@11-02',
  2009: 'melbourne@03-29 sepang@04-05 shanghai@04-19 bahrain@04-26 barcelona@05-10 monaco@05-24 istanbul@06-07 silverstone@06-21 germany_nurb@07-12 hungaroring@07-26 europe_val@08-23 spa@08-30 monza@09-13 singapore@09-27 suzuka@10-04 interlagos@10-18 abudhabi@11-01',
  2010: 'bahrain@03-14 melbourne@03-28 sepang@04-04 shanghai@04-18 barcelona@05-09 monaco@05-16 istanbul@05-30 montreal@06-13 europe_val@06-27 silverstone@07-11 hockenheim@07-25 hungaroring@08-01 spa@08-29 monza@09-12 singapore@09-26 suzuka@10-10 korea@10-24 interlagos@11-07 abudhabi@11-14',
  2011: 'melbourne@03-27 sepang@04-10 shanghai@04-17 istanbul@05-08 barcelona@05-22 monaco@05-29 montreal@06-12 europe_val@06-26 silverstone@07-10 nurburgring@07-24 hungaroring@07-31 spa@08-28 monza@09-11 singapore@09-25 suzuka@10-09 korea@10-16 india@10-30 abudhabi@11-13 interlagos@11-27',
  2012: 'melbourne@03-18 sepang@03-25 shanghai@04-15 bahrain@04-22 barcelona@05-13 monaco@05-27 montreal@06-10 europe_val@06-24 silverstone@07-08 hockenheim@07-22 hungaroring@07-29 spa@09-02 monza@09-09 singapore@09-23 suzuka@10-07 korea@10-14 india@10-28 abudhabi@11-04 cota@11-18 interlagos@11-25',
  2013: 'melbourne@03-17 sepang@03-24 shanghai@04-14 bahrain@04-21 barcelona@05-12 monaco@05-26 montreal@06-09 silverstone@06-30 nurburgring@07-07 hungaroring@07-28 spa@08-25 monza@09-08 singapore@09-22 korea@10-06 suzuka@10-13 india@10-27 abudhabi@11-03 cota@11-17 interlagos@11-24',
  2014: 'melbourne@03-16 sepang@03-30 bahrain@04-06 shanghai@04-20 barcelona@05-11 monaco@05-25 montreal@06-08 austria@06-22 silverstone@07-06 hockenheim@07-20 hungaroring@07-27 spa@08-24 monza@09-07 singapore@09-21 suzuka@10-05 sochi@10-12 cota@11-02 interlagos@11-09 abudhabi@11-23',
  2015: 'melbourne@03-15 sepang@03-29 shanghai@04-12 bahrain@04-19 barcelona@05-10 monaco@05-24 montreal@06-07 austria@06-21 silverstone@07-05 hungaroring@07-26 spa@08-23 monza@09-06 singapore@09-20 suzuka@09-27 sochi@10-11 cota@10-25 mexico@11-01 interlagos@11-15 abudhabi@11-29',
  2016: 'melbourne@03-20 bahrain@04-03 shanghai@04-17 sochi@05-01 barcelona@05-15 monaco@05-29 montreal@06-12 europe_baku@06-19 austria@07-03 silverstone@07-10 hungaroring@07-24 hockenheim@07-31 spa@08-28 monza@09-04 singapore@09-18 sepang@10-02 suzuka@10-09 cota@10-23 mexico@10-30 interlagos@11-13 abudhabi@11-27',
  2017: 'melbourne@03-26 shanghai@04-09 bahrain@04-16 sochi@04-30 barcelona@05-14 monaco@05-28 montreal@06-11 baku@06-25 austria@07-09 silverstone@07-16 hungaroring@07-30 spa@08-27 monza@09-03 singapore@09-17 sepang@10-01 suzuka@10-08 cota@10-22 mexico@10-29 interlagos@11-12 abudhabi@11-26',
  2018: 'melbourne@03-25 bahrain@04-08 shanghai@04-15 baku@04-29 barcelona@05-13 monaco@05-27 montreal@06-10 paulricard@06-24 austria@07-01 silverstone@07-08 hockenheim@07-22 hungaroring@07-29 spa@08-26 monza@09-02 singapore@09-16 sochi@09-30 suzuka@10-07 cota@10-21 mexico@10-28 interlagos@11-11 abudhabi@11-25',
  2019: 'melbourne@03-17 bahrain@03-31 shanghai@04-14 baku@04-28 barcelona@05-12 monaco@05-26 montreal@06-09 paulricard@06-23 austria@06-30 silverstone@07-14 hockenheim@07-28 hungaroring@08-04 spa@09-01 monza@09-08 singapore@09-22 sochi@09-29 suzuka@10-13 mexico@10-27 cota@11-03 interlagos@11-17 abudhabi@12-01',
  2020: 'austria@07-05 styria@07-12 hungaroring@07-19 silverstone@08-02 silverstone70@08-09 barcelona@08-16 spa@08-30 monza@09-06 tuscany@09-13 sochi@09-27 eifel@10-11 portimao@10-25 emilia@11-01 istanbul@11-15 bahrain@11-29 sakhir@12-06 abudhabi@12-13',
  2021: 'bahrain@03-28 emilia@04-18 portimao@05-02 barcelona@05-09 monaco@05-23 baku@06-06 paulricard@06-20 styria@06-27 austria@07-04 silverstone@07-18* hungaroring@08-01 spa@08-29 zandvoort@09-05 monza@09-12* sochi@09-26 istanbul@10-10 cota@10-24 mexico@11-07 interlagos@11-14* losail@11-21 jeddah@12-05 abudhabi@12-12',
  2022: 'bahrain@03-20 jeddah@03-27 melbourne@04-10 emilia@04-24* miami@05-08 barcelona@05-22 monaco@05-29 baku@06-12 montreal@06-19 silverstone@07-03 austria@07-10* paulricard@07-24 hungaroring@07-31 spa@08-28 zandvoort@09-04 monza@09-11 singapore@10-02 suzuka@10-09 cota@10-23 mexico@10-30 interlagos@11-13* abudhabi@11-20',
  2023: 'bahrain@03-05 jeddah@03-19 melbourne@04-02 baku@04-30* miami@05-07 monaco@05-28 barcelona@06-04 montreal@06-18 austria@07-02* silverstone@07-09 hungaroring@07-23 spa@07-30* zandvoort@08-27 monza@09-03 singapore@09-17 suzuka@09-24 losail@10-08* cota@10-22* mexico@10-29 interlagos@11-05* lasvegas@11-18 abudhabi@11-26',
  2024: 'bahrain@03-02 jeddah@03-09 melbourne@03-24 suzuka@04-07 shanghai@04-21* miami@05-05* emilia@05-19 monaco@05-26 montreal@06-09 barcelona@06-23 austria@06-30* silverstone@07-07 hungaroring@07-21 spa@07-28 zandvoort@08-25 monza@09-01 baku@09-15 singapore@09-22 cota@10-20* mexico@10-27 interlagos@11-03* lasvegas@11-23 losail@12-01* abudhabi@12-08',
  2025: 'melbourne@03-16 shanghai@03-23* suzuka@04-06 bahrain@04-13 jeddah@04-20 miami@05-04* emilia@05-18 monaco@05-25 barcelona@06-01 montreal@06-15 austria@06-29 silverstone@07-06 spa@07-27* hungaroring@08-03 zandvoort@08-31 monza@09-07 baku@09-21 singapore@10-05 cota@10-19* mexico@10-26 interlagos@11-09* lasvegas@11-22 losail@11-30* abudhabi@12-07',
  2026: 'melbourne@03-08 shanghai@03-15* suzuka@03-29 miami@05-03* montreal@05-24* monaco@06-07 barcelona@06-14 austria@06-28 silverstone@07-05* spa@07-19 hungaroring@07-26 zandvoort@08-23* monza@09-06 madrid@09-13 baku@09-26 singapore@10-11* cota@10-25 mexico@11-01 interlagos@11-08 lasvegas@11-21 losail@11-29 abudhabi@12-06',
};

function circuit(id) {
  const base = EVENT_ALIASES[id] || id;
  const c = C[base];
  if (!c) return null;
  const real = c.alias ? C[c.alias] : c;
  return Object.assign({}, real, { id: c.alias || base, eventId: id, gp: EVENT_NAMES[id] || c.gp || real.gp, name: c.name || real.name });
}

function calendar(year) {
  let y = year;
  if (!CAL[y]) y = year > 2026 ? 2026 : year < 2007 ? 2007 : y;
  const list = (CAL[y] || '').split(/\s+/).filter(Boolean);
  return list.map((tok, i) => {
    const sprint = tok.endsWith('*');
    const [id, md] = tok.replace('*', '').split('@');
    const c = circuit(id);
    return { round: i + 1, event: id, circuit: c.id, gp: c.gp, name: c.name, country: c.country, flag: c.flag,
      date: year + '-' + md, sprint };
  });
}

function hasCalendar(year) { return !!CAL[year]; }

function allCircuitIds() { return Object.keys(C).filter(k => !C[k].alias); }

// Heure de depart realiste
function raceHour(c, year) {
  if (!c) return 14;
  if (c.night && year >= c.night.from) return c.night.hour;
  if (c.id === 'abudhabi' && year < 2009) return 14;
  if (c.id === 'singapore') return 20;
  if (c.id === 'losail' && year === 2021) return 17;
  if (c.id === 'sakhir') return 20;
  return c.hour || 14;
}

// Distance de course (305 km, Monaco 260)
function raceLaps(c) {
  const km = (c && c.km) || 5;
  const dist = (c && c.distKm) || 305;
  return Math.ceil(dist / km);
}

module.exports = { CIRCUITS: C, calendar, circuit, hasCalendar, allCircuitIds, raceHour, raceLaps, EVENT_NAMES };
