window.YN_IMG={"djeneba": "img/avatar-djeneba.jpg", "koffi": "img/avatar-koffi.jpg", "fatima": "img/avatar-fatima.jpg", "kouassi": "img/avatar-kouassi.jpg", "adjoua": "img/avatar-adjoua.jpg", "pere-noel": "img/avatar-pere-noel.jpg", "logo": "img/favicon.svg"};
window.YN_CADEAU={"djeneba": "gift/djeneba.jpg", "koffi": "gift/koffi.jpg", "fatima": "gift/fatima.jpg", "kouassi": "gift/kouassi.jpg", "adjoua": "gift/adjoua.jpg", "pere-noel": "gift/pere-noel.jpg"};
/* Données partagées par les écrans du parcours (mêmes libellés que la landing). */
window.YN_EXPERTS={
  djeneba:{p:"Djénéba",nom:"Djénéba",metier:"Chief of Staff & Direction",cadeau:"votre feuille de route 2027",c:"#C43D29"},
  koffi:{p:"Koffi",nom:"Koffi",metier:"Design & Brand",cadeau:"votre nouveau site internet",c:"#FDB514"},
  fatima:{p:"Fatima",nom:"Fatima",metier:"Marketing & Contenu",cadeau:"vos flyers et vidéos pour les réseaux",c:"#623595"},
  kouassi:{p:"Kouassi",nom:"Kouassi",metier:"Commercial & Ventes",cadeau:"la liste de vos 20 prochains clients",c:"#019D5E"},
  adjoua:{p:"Adjoua",nom:"Adjoua",metier:"Recrutement",cadeau:"votre prochain recrutement",c:"#4489CA"},
  "pere-noel":{p:"Père Noël",nom:"le Père Noël",metier:"Pour toute la famille",cadeau:"un conte de Noël pour vos enfants",c:"#BC2127"}
};
window.YN_ORDRE=["djeneba","koffi","fatima","kouassi","adjoua","pere-noel"];
window.YN={
  params:new URLSearchParams(location.search),
  /* La carte : `?carte=`, sinon l'adresse `/noel/carte/<clé>` sous laquelle le QR a mené. */
  /* Ce que la page de la carte a retenu en menant au formulaire (/noel) : { carte, action, onglet }. */
  vise(){try{return JSON.parse(sessionStorage.getItem("yelema-noel"))||{}}catch(e){return {}}},
  carte(){const k=this.params.get("carte")||(/\/noel\/carte\/([a-z-]+)\/?$/.exec(location.pathname)||[])[1]||this.vise().carte;return YN_EXPERTS[k]?k:"fatima"},
  /* Rien n'est gardé dans le navigateur : le compte vit au back-office. */
  lire(){return null},
  ecrire(){},
  demo:{prenom:"Aïcha",nom:"Aïcha Konan",email:"aicha@lumiere-ci.com",entreprise:"Lumière CI",poste:"Directrice générale",tel:"",mode:"inscription"},
  esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
};
