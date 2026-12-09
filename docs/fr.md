# M-Bus filaire — Compteurs M-Bus filaires

Lit vos compteurs M-Bus filaires (électricité, eau, gaz, chaleur) via une passerelle TCP, en local, sans cloud.

## Prérequis

- Un maître M-Bus (convertisseur de niveau) câblé à vos compteurs.
- Une passerelle série-Ethernet (ou `ser2net` / `socat` sur une machine) qui expose le port série M-Bus en socket TCP. L'intégration tourne dans un conteneur isolé sans accès série : elle ne parle qu'en TCP.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **M-Bus filaire** et cliquez sur **Installer**.
3. Attendez le démarrage du conteneur.

## Configuration

Ouvrez l'onglet **Configuration** :

- **Adresse de la passerelle** et **Port de la passerelle** : où écoute la passerelle M-Bus TCP.
- **Adresses des compteurs** : les adresses primaires (0 à 250) de vos compteurs, séparées par des virgules, plages admises (`1, 2, 5-8`).
- **Intervalle de lecture** : fréquence de lecture des compteurs (une minute minimum, 15 minutes par défaut : le M-Bus est lent, ne lisez pas trop souvent).
- **Délai de réponse** : durée d'attente d'un compteur.

Utilisez **Tester la passerelle et les compteurs** pour vérifier le câblage, puis ouvrez l'onglet Découverte de l'intégration pour ajouter vos compteurs.

## Utilisation

Chaque compteur devient un appareil nommé d'après son type, son fabricant et son numéro de série. Le numéro de série identifie le compteur : changer son adresse sur le bus ne crée pas de nouvel appareil. Selon ce que le compteur communique, vous obtenez énergie (kWh), puissance (W), tension (V), courant (A), volume (m³), débit (m³/h) et températures. Les valeurs sont historisées et peuvent être tracées.

## Scènes et tableaux de bord

- Déclencheur **Compteur hors ligne** : un compteur a échoué trois lectures de suite. Variables : `meter`, `address`.
- Déclencheur **Compteur de nouveau en ligne** : un compteur hors ligne répond de nouveau.
- Action **Lire les compteurs maintenant** : lit un compteur ou tous ; sorties `refreshed` et `failed`.
- Widget **Compteurs M-Bus** : valeur principale en direct de chaque compteur, son état de connexion et un bouton de relecture.

## Dépannage

Vérifiez que l'adresse et le port de la passerelle sont joignables depuis Gladys, que les compteurs sont alimentés sur le bus et que leurs adresses primaires sont correctes. Les compteurs répondent lentement : augmentez le délai de réponse en cas d'échec.
