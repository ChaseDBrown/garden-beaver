#!/usr/bin/env python3
"""Generates src/data/plantCatalogZone7.ts from compact rows.

Row: common, botanical, stratum(T/S/P/G), foliage(E/D), widthFt, heightFt,
     sunMin, sunMax, zoneMin, zoneMax, moisture(D/M/W letters),
     bloomSeason, bloomHex, foliageHex, note
Run: python3 scripts/gen-zone7-catalog.py
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src/data/plantCatalogZone7.ts'
EXISTING = (ROOT / 'src/data/plantCatalog.ts').read_text()

ROWS = [
  # ---------------- TREES (40) ----------------
  ("White Oak","Quercus alba","T","D",60,70,6,10,3,9,"M","Spring","#8A9A5B","#4A7A3C","Majestic long-lived native shade tree for large lots; wildlife magnet."),
  ("Willow Oak","Quercus phellos","T","D",40,60,6,10,5,9,"MW","Spring","#8A9A5B","#5C8A3E","Fast-growing native oak with fine willow-like leaves; classic street tree."),
  ("Southern Red Oak","Quercus falcata","T","D",50,70,6,10,6,9,"DM","Spring","#8A9A5B","#4A7A3C","Tough native oak for dry clay and sandy sites."),
  ("Scarlet Oak","Quercus coccinea","T","D",45,65,6,10,4,9,"DM","Spring","#8A9A5B","#4E8040","Brilliant scarlet fall color; tolerates dry, acidic soil."),
  ("Shumard Oak","Quercus shumardii","T","D",50,60,6,10,5,9,"MD","Spring","#8A9A5B","#4E8040","Fast, stately oak with red fall color and good drought tolerance."),
  ("Swamp White Oak","Quercus bicolor","T","D",50,60,6,10,3,8,"MW","Spring","#8A9A5B","#4F8242","Handles wet and compacted soils; peeling bark adds winter interest."),
  ("Tulip Poplar","Liriodendron tulipifera","T","D",35,80,6,10,4,9,"M","Late Spring","#E8B84A","#5B8F3C","Tall native with tulip-like blooms and golden fall color; needs space."),
  ("Sweetgum 'Rotundiloba'","Liquidambar styraciflua","T","D",35,60,6,10,5,9,"MW","Spring","#A8B26A","#4D7F3E","Fruitless cultivar of the native sweetgum with star-shaped leaves and rich fall color."),
  ("Bald Cypress","Taxodium distichum","T","D",25,60,6,10,4,10,"MW","Spring","#9A7A5B","#6A9A48","Feathery deciduous conifer that thrives in wet or dry soils."),
  ("Dawn Redwood","Metasequoia glyptostroboides","T","D",25,75,6,10,4,8,"MW","Spring","#9A7A5B","#6FA04C","Fast, pyramidal deciduous conifer with russet fall needles."),
  ("American Sycamore","Platanus occidentalis","T","D",60,80,6,10,4,9,"MW","Spring","#A8B26A","#5A8A42","Huge native with mottled white bark for floodplains and big yards."),
  ("Sugar Maple","Acer saccharum","T","D",45,65,5,9,3,8,"M","Spring","#C9C14A","#4A7A3A","Classic shade tree with spectacular orange fall color; cooler microclimates best."),
  ("Chalkbark Maple","Acer leucoderme","T","D",25,30,3,8,5,9,"M","Spring","#C9C14A","#5B8F3C","Small, heat-tolerant maple with pale bark and glowing fall color."),
  ("Trident Maple","Acer buergerianum","T","D",25,30,5,9,5,9,"MD","Spring","#C9C14A","#4A7A3A","Compact, tough street tree with exfoliating bark."),
  ("Paperbark Maple","Acer griseum","T","D",20,25,4,8,4,8,"M","Spring","#C9A24A","#4A7A3A","Cinnamon peeling bark makes a striking specimen."),
  ("Shagbark Hickory","Carya ovata","T","D",30,70,6,10,4,8,"M","Spring","#A8B26A","#4E8040","Native hickory with shaggy bark, golden fall color and edible nuts."),
  ("Pecan","Carya illinoinensis","T","D",50,70,7,10,5,9,"M","Spring","#A8B26A","#4E8040","Large nut-bearing shade tree for deep, fertile soil."),
  ("Southern Sugar Maple 'Caddo'","Acer barbatum","T","D",40,50,5,9,6,9,"M","Spring","#C9C14A","#4E8040","Heat-adapted southern sugar maple with dependable fall color."),
  ("American Elm 'Princeton'","Ulmus americana","T","D",50,70,6,10,3,9,"M","Spring","#A8B26A","#5B8F3C","Dutch-elm-disease-resistant cultivar with a classic vase form."),
  ("Lacebark Elm","Ulmus parvifolia","T","D",40,45,6,10,5,9,"MD","Late Summer","#A8B26A","#5B8F3C","Mottled exfoliating bark; durable and disease resistant."),
  ("Ginkgo","Ginkgo biloba","T","D",30,60,6,10,3,9,"MD","Spring","#C9C14A","#6FA04C","Living-fossil shade tree with brilliant yellow fall color."),
  ("Yellowwood","Cladrastis kentukea","T","D",40,45,6,10,4,8,"M","Late Spring","#F3EFE6","#5B8F3C","Fragrant white wisteria-like blooms on a smooth gray-barked tree."),
  ("Kentucky Coffeetree","Gymnocladus dioicus","T","D",45,60,6,10,3,8,"MD","Late Spring","#C9D4A0","#4E8040","Bold-textured, tolerant native with excellent winter structure."),
  ("Eastern Hophornbeam","Ostrya virginiana","T","D",25,35,3,8,3,9,"MD","Spring","#B8B26A","#4E8040","Understory native with hop-like fruits and shaggy bark."),
  ("Golden Rain Tree","Koelreuteria paniculata","T","D",25,35,6,10,5,9,"MD","Summer","#F2C84B","#5B8F3C","Summer panicles of yellow flowers followed by papery lanterns."),
  ("Eastern Red Cedar","Juniperus virginiana","T","E",15,40,6,10,2,9,"DM","Spring","#9A8A5B","#2F5A3A","Tough native evergreen for wind screens and dry soils."),
  ("Eastern White Pine","Pinus strobus","T","E",25,60,6,10,3,8,"M","Spring","#9A8A5B","#3B6E4A","Soft-needled native pine that grows quickly into a stately screen."),
  ("Loblolly Pine","Pinus taeda","T","E",30,70,6,10,6,9,"MD","Spring","#9A8A5B","#3B6E4A","Fast Southeastern native pine for large sites."),
  ("American Holly","Ilex opaca","T","E",20,40,3,8,5,9,"M","Spring","#F3EFE6","#2E5A38","Native evergreen with red winter berries on female trees."),
  ("Foster's Holly","Ilex x attenuata 'Fosteri'","T","E",12,25,4,8,6,9,"M","Spring","#F3EFE6","#2E5A38","Narrow pyramidal evergreen holly for screens and corners."),
  ("Nellie R. Stevens Holly","Ilex x 'Nellie R. Stevens'","T","E",12,25,4,8,6,9,"MD","Spring","#F3EFE6","#2E5A38","Heavy-berrying, fast evergreen screen holly."),
  ("Eastern Hemlock","Tsuga canadensis","T","E",25,50,2,6,4,7,"M","Spring","#9A8A5B","#2F5A3A","Graceful shade-tolerant native conifer; monitor for woolly adelgid."),
  ("Carolina Sapphire Cypress","Cupressus arizonica 'Carolina Sapphire'","T","E",15,30,7,10,6,9,"D","Spring","#9A8A5B","#6A8FA8","Blue-gray, fast evergreen screen that tolerates heat and drought."),
  ("Green Giant Arborvitae","Thuja standishii x plicata 'Green Giant'","T","E",12,50,6,10,5,8,"M","Spring","#9A8A5B","#2F5A3A","Rapid evergreen privacy screen with a pyramidal form."),
  ("Deodar Cedar","Cedrus deodara","T","E",30,50,6,10,7,8,"MD","Fall","#9A8A5B","#5A8AA0","Graceful blue-green cedar with weeping branch tips."),
  ("Cherokee Brave Dogwood","Cornus florida 'Cherokee Brave'","T","D",20,20,3,6,5,9,"M","Spring","#C85A6E","#487A44","Red-bracted flowering dogwood with improved disease resistance."),
  ("Pawpaw","Asimina triloba","T","D",15,20,3,8,5,9,"MW","Spring","#6E2B3E","#5B8F3C","Native fruit tree with tropical-tasting fruit; forms colonies."),
  ("Persimmon, American","Diospyros virginiana","T","D",25,40,6,10,4,9,"MD","Spring","#E8E0B8","#4E8040","Tough native with edible fruit and blocky bark."),
  ("Hawthorn 'Winter King'","Crataegus viridis 'Winter King'","T","D",20,25,6,10,4,7,"MD","Spring","#F3EFE6","#4E8040","Red winter berries and silvery bark; good for birds."),
  ("Sourwood","Oxydendrum arboreum","T","D",20,30,4,8,5,9,"M","Summer","#F3EFE6","#4E8040","Native with summer flower sprays and crimson fall foliage; prefers acidic soil."),
  ("Fringe Tree, Chinese","Chionanthus retusus","T","D",20,20,4,8,5,9,"MD","Late Spring","#F3EFE6","#4E8040","Upright small tree with cloudlike white spring blooms."),

  # ---------------- SHRUBS (55, includes vines) ----------------
  ("Red Chokeberry","Aronia arbutifolia","S","D",5,8,4,10,4,9,"MW","Spring","#F3EFE6","#4E8040","Native shrub with red berries and fall color; handles wet soil."),
  ("Black Chokeberry","Aronia melanocarpa","S","D",5,6,4,10,3,8,"MW","Spring","#F3EFE6","#4E8040","Rain-garden favorite with glossy leaves and edible berries."),
  ("Fragrant Sumac 'Gro-Low'","Rhus aromatica 'Gro-Low'","S","D",8,2,4,10,3,9,"DM","Spring","#C9C14A","#4E8040","Low, spreading native sumac for slopes and dry banks."),
  ("Staghorn Sumac","Rhus typhina","S","D",15,15,6,10,3,8,"DM","Summer","#C84A3A","#4E8040","Fuzzy red fruit clusters and fiery fall color; spreads by suckers."),
  ("Winged Sumac","Rhus copallinum","S","D",10,12,6,10,4,9,"D","Summer","#C9C14A","#4E8040","Glossy-leaf native sumac for poor dry soils; pollinator magnet."),
  ("Oakleaf Hydrangea 'Ruby Slippers'","Hydrangea quercifolia 'Ruby Slippers'","S","D",4,5,3,6,5,9,"M","Late Spring","#E8A0B4","#4E8040","Compact oakleaf hydrangea with blooms fading to rose."),
  ("Rose of Sharon","Hibiscus syriacus","S","D",8,10,6,10,5,9,"M","Summer","#C86EA0","#5B8F3C","Late-summer blooming shrub; choose sterile cultivars."),
  ("Knock Out Rose","Rosa 'Radrazz'","S","D",4,4,6,10,5,9,"M","Spring to Fall","#D0304A","#3F7A3E","Low-maintenance repeat bloomer with good disease resistance."),
  ("Carolina Rose","Rosa carolina","S","D",3,3,6,10,4,9,"DM","Late Spring","#E88AA8","#4E8040","Native low rose with single pink flowers and red hips."),
  ("Virginia Rose","Rosa virginiana","S","D",4,5,6,10,3,9,"MD","Late Spring","#E88AA8","#4E8040","Hardy native rose with glossy leaves and bright hips."),
  ("Shrub Rose 'Carefree Beauty'","Rosa 'Bucbi'","S","D",4,4,6,10,4,9,"M","Spring to Fall","#E88AA8","#3F7A3E","Disease-resistant repeat bloomer with fragrant pink flowers."),
  ("Lilac, Miss Kim","Syringa pubescens subsp. patula 'Miss Kim'","S","D",6,7,6,10,3,7,"M","Late Spring","#B49AD0","#4E8040","Compact, fragrant lilac with good heat tolerance."),
  ("Mock Orange","Philadelphus coronarius","S","D",8,10,5,10,4,8,"M","Late Spring","#F3EFE6","#5B8F3C","Intensely fragrant white spring flowers."),
  ("Forsythia, Show Off","Forsythia x intermedia 'Show Off'","S","D",5,5,6,10,5,8,"MD","Early Spring","#F2D84B","#5B8F3C","Compact forsythia with abundant yellow flowers."),
  ("Quince, Flowering","Chaenomeles speciosa","S","D",6,6,6,10,4,9,"MD","Early Spring","#E0503A","#4E8040","Tough early bloomer; thorny and good for hedges."),
  ("Beautybush","Kolkwitzia amabilis","S","D",8,8,6,10,4,8,"M","Late Spring","#E8A0B4","#4E8040","Arching shrub covered in pink bells in late spring."),
  ("Deutzia, Yuki Cherry Blossom","Deutzia x hybrida 'NCDX2'","S","D",3,3,5,10,5,8,"M","Spring","#F3EFE6","#4E8040","Compact deutzia with abundant white-pink flowers."),
  ("Smokebush, Royal Purple","Cotinus coggygria 'Royal Purple'","S","D",10,10,6,10,4,8,"DM","Summer","#B04A6A","#5A2840","Burgundy foliage and cloudlike plumes; drought tolerant."),
  ("American Smoketree","Cotinus obovatus","S","D",12,20,6,10,4,8,"D","Spring","#C8A0B0","#4E8040","Native with spectacular fall color and smoky seed heads."),
  ("Witch Hazel, Vernal","Hamamelis vernalis","S","D",8,8,4,8,4,8,"MD","Winter","#E08A3A","#4E8040","Native late-winter bloomer with fragrant flowers."),
  ("Witch Hazel, Common","Hamamelis virginiana","S","D",12,15,3,8,3,8,"M","Fall","#F2D84B","#4E8040","Native fall-blooming understory shrub with yellow flowers."),
  ("Chinese Witch Hazel 'Arnold Promise'","Hamamelis x intermedia 'Arnold Promise'","S","D",10,12,4,8,5,8,"M","Winter","#F2C84B","#4E8040","Fragrant yellow winter flowers on a vase-shaped shrub."),
  ("Paperbush","Edgeworthia chrysantha","S","D",5,6,3,6,7,10,"M","Winter","#F2D84B","#5B8F3C","Fragrant winter bloomer with bold leaves."),
  ("Sweet Mock Orange, Dwarf","Philadelphus x virginalis 'Miniature Snowflake'","S","D",3,3,5,10,5,8,"M","Late Spring","#F3EFE6","#4E8040","Compact double-flowered mock orange."),
  ("Spirea, Bridal Wreath","Spiraea x vanhouttei","S","D",7,7,6,10,3,8,"M","Spring","#F3EFE6","#5B8F3C","Arching branches covered in white blossoms."),
  ("Spirea, Little Princess","Spiraea japonica 'Little Princess'","S","D",3,3,6,10,3,8,"M","Summer","#E8A0B4","#4E8040","Compact mounding spirea with pink summer flowers."),
  ("Dwarf Abelia, Kaleidoscope","Abelia x grandiflora 'Kaleidoscope'","S","E",3,3,5,10,6,9,"M","Summer","#F3EFE6","#C9A24A","Semi-evergreen with fiery multi-colored foliage."),
  ("Itea 'Little Henry'","Itea virginica 'Sprich'","S","D",3,3,4,8,5,9,"MW","Spring","#F3EFE6","#4E8040","Compact sweetspire with red fall color."),
  ("Indian Hawthorn","Rhaphiolepis indica","S","E",4,5,6,10,7,10,"MD","Spring","#E8A0B4","#2E5A38","Evergreen with pink spring blooms; tolerates salt."),
  ("Gardenia 'Frost Proof'","Gardenia jasminoides 'Frost Proof'","S","E",4,5,4,8,7,10,"M","Summer","#F3EFE6","#2E5A38","Cold-hardy fragrant gardenia."),
  ("Cleyera","Ternstroemia gymnanthera","S","E",8,10,3,8,7,10,"M","Summer","#F3EFE6","#2E5A38","Glossy evergreen screen tolerant of shade."),
  ("Fatsia","Fatsia japonica","S","E",6,8,2,5,7,10,"M","Fall","#F3EFE6","#2E6A3A","Bold tropical-looking foliage for shade."),
  ("Aucuba, Gold Dust","Aucuba japonica 'Variegata'","S","E",5,6,0,4,6,10,"M","Spring","#7A3A3A","#6A8A38","Gold-speckled leaves brighten deep shade."),
  ("Mahonia, Leatherleaf","Berberis bealei","S","E",6,8,2,5,6,9,"M","Winter","#F2D84B","#2E5A38","Winter-blooming evergreen with blue berries."),
  ("Sarcococca, Sweet Box","Sarcococca hookeriana var. humilis","S","E",3,2,0,4,6,9,"M","Winter","#F3EFE6","#2E5A38","Winter-fragrant, deep shade evergreen shrub."),
  ("Skimmia","Skimmia japonica","S","E",4,4,1,4,6,8,"M","Spring","#F3EFE6","#2E5A38","Compact evergreen with red winter berries."),
  ("Dwarf Southern Wax Myrtle","Morella pusilla","S","E",4,3,5,10,7,10,"DM","Spring","#9A8A5B","#4E7A48","Compact native for coastal and sandy sites."),
  ("Yew, Japanese","Taxus cuspidata","S","E",5,10,3,8,4,7,"M","Spring","#9A8A5B","#2F5A3A","Dense evergreen for formal hedges."),
  ("Juniper, Blue Point","Juniperus chinensis 'Blue Point'","S","E",6,12,6,10,4,9,"D","Spring","#9A8A5B","#5A8AA0","Cone-shaped blue-green evergreen screen."),
  ("Dwarf Alberta Spruce","Picea glauca 'Conica'","S","E",4,8,6,10,3,6,"M","Spring","#9A8A5B","#4E8A50","Neat pyramidal evergreen accent."),
  ("Mugo Pine, Dwarf","Pinus mugo 'Slowmound'","S","E",3,3,6,10,3,7,"D","Spring","#9A8A5B","#2E5A38","Tight mounding pine for rock gardens."),
  ("Gold Mop Cypress","Chamaecyparis pisifera 'Filifera Aurea'","S","E",5,6,5,10,4,8,"M","Spring","#9A8A5B","#C9B040","Golden thread-leaf evergreen accent."),
  ("Podocarpus","Podocarpus macrophyllus","S","E",6,12,3,8,7,10,"M","Spring","#9A8A5B","#2E5A38","Upright evergreen for screens and hedges."),
  ("Carolina Jessamine","Gelsemium sempervirens","S","E",3,15,5,10,6,10,"MD","Early Spring","#F2D84B","#3B6E4A","Native evergreen vine with fragrant yellow trumpets; plant parts are toxic."),
  ("Trumpet Honeysuckle","Lonicera sempervirens","S","D",3,15,6,10,4,9,"M","Spring to Summer","#E0503A","#5B8F3C","Native twining vine beloved by hummingbirds."),
  ("Crossvine","Bignonia capreolata","S","E",4,25,5,10,6,9,"MD","Spring","#E08A3A","#4E8040","Native vine with orange-red trumpets for fences and arbors."),
  ("Virginia Creeper","Parthenocissus quinquefolia","S","D",6,30,2,10,3,9,"MD","Summer","#C9D4A0","#4E8040","Native vine with brilliant red fall foliage; clings to masonry."),
  ("Passionflower, Maypop","Passiflora incarnata","S","D",4,10,6,10,5,10,"MD","Summer","#B49AD0","#5B8F3C","Native vine with exotic flowers and edible fruit."),
  ("Clematis, Virgin's Bower","Clematis virginiana","S","D",4,15,4,10,3,8,"MW","Late Summer","#F3EFE6","#5B8F3C","Native clematis with fluffy white blooms."),
  ("Clematis 'Jackmanii'","Clematis x jackmanii","S","D",4,10,5,10,4,9,"M","Summer","#6A3A9A","#4E8040","Classic purple-flowered climbing clematis."),
  ("Climbing Hydrangea","Hydrangea anomala subsp. petiolaris","S","D",6,30,2,6,4,8,"M","Early Summer","#F3EFE6","#4E8040","Self-clinging vine for shady walls."),
  ("American Wisteria","Wisteria frutescens","S","D",6,25,5,10,5,9,"MW","Late Spring","#B49AD0","#5B8F3C","Better-behaved native wisteria with fragrant lavender clusters."),
  ("Dutchman's Pipe","Aristolochia macrophylla","S","D",4,25,2,8,4,8,"M","Late Spring","#7A8A3A","#4E8040","Large heart-shaped leaves; host plant for pipevine swallowtails."),
  ("Hardy Kiwi, Arctic Beauty","Actinidia kolomikta","S","D",5,15,4,8,4,8,"M","Late Spring","#F3EFE6","#C8A0B0","Pink-and-white splashed leaves on a vigorous vine."),
  ("Coral Honeysuckle 'Major Wheeler'","Lonicera sempervirens 'Major Wheeler'","S","D",3,12,6,10,4,9,"M","Spring to Fall","#E0503A","#4E8040","Mildew-resistant, long-blooming native vine."),
  ("Climbing Rose 'New Dawn'","Rosa 'New Dawn'","S","D",6,12,6,10,5,9,"M","Spring to Fall","#E8A0B4","#3F7A3E","Reliable pale-pink repeat bloomer for trellises."),

  # ---------------- PERENNIALS (60) ----------------
  ("Purple Coneflower 'PowWow Wild Berry'","Echinacea purpurea 'PowWow Wild Berry'","P","D",2,2,6,10,3,9,"MD","Summer","#B0306A","#4E8040","Compact, long-blooming coneflower."),
  ("Pale Purple Coneflower","Echinacea pallida","P","D",2,3,6,10,3,8,"DM","Early Summer","#C890B0","#4E8040","Slender-petaled prairie native."),
  ("Yellow Coneflower","Echinacea paradoxa","P","D",2,3,6,10,4,8,"DM","Summer","#F2C84B","#4E8040","Drooping golden petals; native to the Ozarks."),
  ("Brown-Eyed Susan","Rudbeckia triloba","P","D",2,4,6,10,3,10,"MD","Late Summer","#F2C84B","#4E8040","Short-lived but self-sowing, free-blooming native."),
  ("Giant Coneflower","Rudbeckia maxima","P","D",3,6,6,10,4,9,"MD","Summer","#F2C84B","#6A9A8A","Blue-green foliage topped with tall yellow flowers."),
  ("Sweet Coneflower","Rudbeckia subtomentosa","P","D",3,4,6,10,4,8,"MD","Late Summer","#F2C84B","#4E8040","Vanilla-scented blooms for late-season color."),
  ("Wild Quinine","Parthenium integrifolium","P","D",2,3,6,10,4,8,"DM","Summer","#F3EFE6","#4E8040","Button-like white flowers attract pollinators."),
  ("Compass Plant","Silphium laciniatum","P","D",3,8,7,10,3,9,"MD","Summer","#F2C84B","#4E8040","Towering prairie native with deeply cut leaves."),
  ("Cup Plant","Silphium perfoliatum","P","D",3,7,6,10,3,9,"MW","Summer","#F2C84B","#4E8040","Bold tall perennial; bird magnet."),
  ("Tall Ironweed","Vernonia gigantea","P","D",3,7,6,10,5,9,"MW","Late Summer","#8A4A9A","#4E8040","Rich purple blooms attract butterflies."),
  ("New York Ironweed","Vernonia noveboracensis","P","D",3,6,6,10,5,9,"MW","Late Summer","#8A4A9A","#4E8040","Deep purple native for wet meadows."),
  ("Smooth Aster","Symphyotrichum laeve","P","D",3,4,5,10,3,9,"DM","Fall","#8A7AC0","#6A9A8A","Blue fall aster with glaucous foliage."),
  ("Heart-Leaved Aster","Symphyotrichum cordifolium","P","D",2,3,2,6,3,8,"M","Fall","#B4B8E0","#4E8040","Shade-tolerant fall aster."),
  ("Goldenrod, Fireworks","Solidago rugosa 'Fireworks'","P","D",3,4,6,10,3,9,"MD","Fall","#F2C84B","#4E8040","Well-behaved goldenrod with arching plumes."),
  ("Showy Goldenrod","Solidago speciosa","P","D",2,4,6,10,3,9,"DM","Fall","#F2C84B","#4E8040","Upright goldenrod for pollinators."),
  ("Zigzag Goldenrod","Solidago flexicaulis","P","D",2,3,2,6,3,8,"M","Fall","#F2C84B","#4E8040","Shade-tolerant goldenrod with zigzag stems."),
  ("Blue Wood Aster","Symphyotrichum cordifolium 'Avondale'","P","D",2,3,2,6,3,8,"M","Fall","#B4B8E0","#4E8040","Light-blue woodland aster."),
  ("Culver's Root","Veronicastrum virginicum","P","D",3,5,6,10,3,8,"MW","Summer","#F3EFE6","#4E8040","Stately white spires; pollinator magnet."),
  ("Great Blue Lobelia","Lobelia siphilitica 'Blue Spires'","P","D",2,3,3,8,4,9,"MW","Late Summer","#4E68C8","#4E8040","Blue spikes for moist soils."),
  ("Turtlehead, Pink","Chelone obliqua","P","D",2,3,3,8,5,9,"MW","Fall","#C85A8E","#4E8040","Pink turtlehead for rain gardens."),
  ("Cardinal Flower 'Black Truffle'","Lobelia cardinalis 'Black Truffle'","P","D",2,3,4,8,3,9,"MW","Late Summer","#D0304A","#4A2838","Dark foliage with scarlet spikes."),
  ("Gayfeather, Dense","Liatris spicata 'Kobold'","P","D",1,2,6,10,3,9,"MD","Summer","#8A4A9A","#4E8040","Compact lavender spires."),
  ("Prairie Blazing Star","Liatris pycnostachya","P","D",2,4,6,10,3,9,"MD","Summer","#8A4A9A","#4E8040","Tall purple spires over grassy foliage."),
  ("Purple Poppy Mallow","Callirhoe involucrata","P","D",3,1,6,10,4,8,"D","Summer","#B0306A","#4E8040","Sprawling magenta cups for dry, sunny sites."),
  ("Lance-Leaf Coreopsis 'Sassy Pants'","Coreopsis 'Sassy Pants'","P","D",2,2,6,10,4,9,"MD","Summer","#F2C84B","#4E8040","Bicolor blooms on a compact plant."),
  ("Threadleaf Coreopsis 'Zagreb'","Coreopsis verticillata 'Zagreb'","P","D",2,1.5,6,10,3,9,"MD","Summer","#F2C84B","#4E8040","Golden threadleaf coreopsis."),
  ("Mountain Coreopsis 'Big Bang'","Coreopsis grandiflora 'Big Bang'","P","D",2,2,6,10,4,9,"MD","Summer","#F2A83A","#4E8040","Large flowers in warm tones."),
  ("Blanket Flower","Gaillardia x grandiflora 'Arizona Sun'","P","D",1.5,1.5,6,10,3,9,"D","Summer","#E0503A","#4E8040","Fiery bicolor blooms for heat and drought."),
  ("Yarrow 'Paprika'","Achillea millefolium 'Paprika'","P","D",2,2,6,10,3,8,"D","Summer","#D0304A","#4E8040","Brightly colored flat-topped flowers."),
  ("Salvia 'May Night'","Salvia x sylvestris 'May Night'","P","D",2,2,6,10,3,8,"MD","Late Spring","#4E3AA0","#4E8040","Rich purple spikes; rebloom after shearing."),
  ("Mexican Bush Sage","Salvia leucantha","P","D",3,4,6,10,7,10,"D","Fall","#8A4A9A","#8AA090","Velvety purple spikes in fall; cut back in spring."),
  ("Anise Hyssop","Agastache foeniculum","P","D",2,3,6,10,4,9,"MD","Summer","#8A7AC0","#4E8040","Licorice-scented blooms beloved by bees."),
  ("Hummingbird Mint","Agastache 'Blue Fortune'","P","D",2,3,6,10,5,9,"MD","Summer","#8A7AC0","#4E8040","Long-blooming hybrid; pollinator magnet."),
  ("Catmint 'Walker's Low'","Nepeta racemosa 'Walker's Low'","P","D",3,2,6,10,3,8,"D","Spring to Fall","#6A60C8","#8AA090","Massive display of lavender-blue flowers."),
  ("Russian Sage","Perovskia atriplicifolia","P","D",3,4,6,10,4,9,"D","Summer","#8A7AC0","#8AA090","Silvery airy stems and lavender flowers."),
  ("Lavender 'Phenomenal'","Lavandula x intermedia 'Phenomenal'","P","E",3,3,6,10,5,9,"D","Summer","#8A7AC0","#8AA090","Best lavender for humid zones."),
  ("Sneezeweed","Helenium autumnale","P","D",3,4,6,10,3,8,"MW","Late Summer","#E08A3A","#4E8040","Fall-bloomer with russet daisies."),
  ("Shasta Daisy 'Becky'","Leucanthemum x superbum 'Becky'","P","D",2,3,6,10,4,9,"M","Summer","#F3EFE6","#4E8040","Tough late-blooming daisy."),
  ("Gloriosa Daisy","Rudbeckia hirta","P","D",2,2,6,10,3,9,"MD","Summer","#F2C84B","#4E8040","Short-lived native with bold golden blooms."),
  ("Penstemon 'Husker Red'","Penstemon digitalis 'Husker Red'","P","D",2,3,6,10,3,8,"MD","Early Summer","#F3EFE6","#7A3A48","Dark foliage and white blooms."),
  ("Hairy Beardtongue","Penstemon hirsutus","P","D",1.5,1.5,5,10,3,8,"DM","Late Spring","#B49AD0","#4E8040","Low, hardy penstemon for dry sites."),
  ("False Sunflower","Heliopsis helianthoides","P","D",3,4,6,10,3,9,"MD","Summer","#F2C84B","#4E8040","Long-blooming golden daisies."),
  ("Whorled Milkweed","Asclepias verticillata","P","D",2,2,6,10,3,9,"D","Summer","#F3EFE6","#4E8040","Fine-textured native milkweed."),
  ("Common Milkweed","Asclepias syriaca","P","D",3,4,6,10,3,9,"MD","Summer","#C890B0","#4E8040","Essential monarch host; spreads by rhizomes."),
  ("Fragrant Giant Hyssop","Agastache scrophulariifolia","P","D",2,5,4,10,4,8,"MW","Summer","#B49AD0","#4E8040","Tall native pollinator plant."),
  ("Obedient Plant","Physostegia virginiana","P","D",2,3,5,10,3,9,"MW","Late Summer","#E8A0B4","#4E8040","Spreading perennial with pink spires."),
  ("Wild Blue Phlox","Phlox divaricata 'Blue Moon'","P","D",1,1,2,6,3,9,"M","Spring","#8A9AE0","#4E8040","Fragrant blue spring carpet for woodland edges."),
  ("Garden Phlox 'David'","Phlox paniculata 'David'","P","D",3,4,6,10,4,8,"M","Summer","#F3EFE6","#4E8040","Mildew-resistant white phlox."),
  ("Woodland Phlox, Stoloniferous","Phlox stolonifera","P","D",1,0.5,2,5,4,9,"M","Spring","#B49AD0","#4E8040","Low native spreader for shade."),
  ("Virginia Bluebells","Mertensia virginica","P","D",1.5,1.5,2,5,3,8,"M","Spring","#6AA0E0","#6A9A48","Spring ephemeral that carpets woodland floors."),
  ("Wild Geranium","Geranium maculatum","P","D",1.5,1.5,2,5,3,8,"M","Spring","#B04A8A","#4E8040","Native woodland geranium."),
  ("Hardy Geranium 'Rozanne'","Geranium 'Gerwat'","P","D",2,1.5,4,9,5,8,"M","Summer","#6A60C8","#4E8040","Nonstop violet-blue blooms."),
  ("Foamflower 'Pink Skyrocket'","Tiarella 'Pink Skyrocket'","P","E",1.5,1,1,4,4,9,"M","Spring","#F3C8D4","#4E8040","Shade-loving evergreen foamflower."),
  ("Coral Bells 'Palace Purple'","Heuchera micrantha 'Palace Purple'","P","E",1.5,1.5,2,6,4,9,"M","Summer","#F3EFE6","#6A3A5A","Burgundy foliage anchors shade borders."),
  ("Hosta 'Sum and Substance'","Hosta 'Sum and Substance'","P","D",4,3,1,5,3,9,"M","Summer","#C9B4E0","#9ABA50","Giant chartreuse hosta."),
  ("Japanese Painted Fern","Athyrium niponicum var. pictum","P","D",1.5,1.5,1,4,3,8,"M","Foliage","#C8B8D0","#9AAAB8","Silvery-burgundy fronds light up shade."),
  ("Autumn Fern","Dryopteris erythrosora","P","E",2,2,1,4,5,9,"M","Foliage","#B8683A","#8A5A40","Copper-new fronds with evergreen presence."),
  ("Royal Fern","Osmunda regalis","P","D",4,4,2,6,3,9,"MW","Foliage","#B8683A","#4E8040","Majestic fern for wet soil."),
  ("Hay-Scented Fern","Dennstaedtia punctilobula","P","D",2,2,2,6,3,8,"DM","Foliage","#B8683A","#6A9A48","Native, spreading fern."),
  ("Pink Turtlehead","Chelone lyonii 'Hot Lips'","P","D",2,3,3,8,3,9,"MW","Fall","#C85A8E","#4E8040","Rosy fall blooms."),
  ("Wild Indigo, Yellow","Baptisia sphaerocarpa","P","D",3,3,6,10,4,9,"D","Spring","#F2C84B","#4E8040","Long-lived native with golden spring spires."),
  ("Wild Indigo, White","Baptisia alba","P","D",3,4,6,10,5,9,"MD","Late Spring","#F3EFE6","#4E8040","Tall white spires and black seed pods."),
  ("False Indigo 'Purple Smoke'","Baptisia 'Purple Smoke'","P","D",3,4,6,10,3,9,"D","Spring","#6A4A9A","#4E8040","Hybrid baptisia with smoky violet blooms."),
  ("Bluestar, Arkansas","Amsonia hubrichtii 'Butterscotch'","P","D",3,3,5,10,4,9,"MD","Spring","#7A9AD0","#6A9A48","Fine-textured foliage with golden fall color."),
  ("Eastern Bluestar","Amsonia tabernaemontana","P","D",3,3,4,10,3,9,"MW","Spring","#7A9AD0","#4E8040","Sky-blue star flowers."),
  ("Sundrops","Oenothera fruticosa","P","D",1.5,2,6,10,4,8,"DM","Late Spring","#F2D84B","#4E8040","Cheerful yellow flowers on compact plants."),
  ("Joe Pye Weed 'Little Joe'","Eutrochium dubium 'Little Joe'","P","D",3,4,6,10,4,9,"MW","Late Summer","#C890B0","#4E8040","Compact Joe-Pye."),

  # ---------------- GROUNDCOVERS & GRASSES (30) ----------------
  ("Prairie Smoke","Geum triflorum","G","D",1,1,6,10,3,7,"D","Spring","#C890B0","#4E8040","Feathery seed heads; low-grower for dry prairies."),
  ("Creeping Raspberry","Rubus pentalobus","G","E",4,0.5,2,8,6,9,"M","Summer","#F3EFE6","#4E8040","Glossy evergreen groundcover."),
  ("Evergreen Sedge 'Evergold'","Carex oshimensis 'Evergold'","G","E",1.5,1,2,6,5,9,"M","Foliage","#C9C14A","#C9B040","Variegated clumping sedge."),
  ("Cheddar Pinks","Dianthus gratianopolitanus","G","E",1,0.5,6,10,3,9,"D","Spring","#C85A8E","#6A8FA0","Fragrant pink blooms over blue-gray mats."),
  ("Moss Phlox 'Candy Stripe'","Phlox subulata 'Candy Stripe'","G","E",2,0.5,6,10,3,9,"D","Spring","#E8A0B4","#4E8040","Carpet of striped blooms."),
  ("Woolly Thyme","Thymus pseudolanuginosus","G","E",2,0.2,6,10,4,9,"D","Summer","#E8A0B4","#8AA090","Soft gray carpet; tolerates foot traffic."),
  ("Elfin Thyme","Thymus serpyllum 'Elfin'","G","E",1,0.2,6,10,4,9,"D","Summer","#C890B0","#4E8040","Tiny-leaved, very low and aromatic."),
  ("Irish Moss","Sagina subulata","G","E",1,0.2,3,6,4,8,"M","Spring","#F3EFE6","#4E8040","Moss-like carpet for stepping stones."),
  ("Golden Creeping Jenny","Lysimachia nummularia 'Aurea'","G","E",2,0.2,3,8,3,9,"MW","Summer","#F2D84B","#C9C14A","Chartreuse spreader for moist soil."),
  ("Bigroot Geranium","Geranium macrorrhizum","G","E",2,1,2,6,3,8,"DM","Spring","#E8A0B4","#4E8040","Fragrant, dry-shade groundcover."),
  ("Barrenwort","Epimedium x versicolor 'Sulphureum'","G","E",1.5,1,1,4,4,9,"DM","Spring","#F2D84B","#4E8040","Superb dry-shade groundcover."),
  ("Lilyturf, Variegated","Liriope muscari 'Variegata'","G","E",1.5,1,2,8,5,10,"MD","Late Summer","#8A4A9A","#C9C14A","Striped foliage for edging."),
  ("Mondo Grass, Black","Ophiopogon planiscapus 'Nigrescens'","G","E",1,0.5,2,8,6,10,"M","Summer","#F3C8D4","#2E2E3A","Near-black grass-like foliage."),
  ("Green Carpet Lamium","Lamium galeobdolon","G","E",2,0.8,2,6,4,9,"M","Spring","#F2D84B","#C9C9A0","Silver-marked groundcover for shade."),
  ("Wild Strawberry","Fragaria virginiana","G","D",2,0.5,4,10,3,9,"MD","Spring","#F3EFE6","#4E8040","Native fruiting groundcover."),
  ("Dwarf Crested Iris","Iris cristata","G","D",1,0.5,2,6,3,9,"M","Spring","#6A80D0","#4E8040","Native woodland spreader."),
  ("Veronica 'Georgia Blue'","Veronica peduncularis 'Georgia Blue'","G","E",2,0.5,5,10,4,8,"M","Spring","#4E68C8","#4E8040","Vivid blue blooms on glossy mats."),
  ("Ice Plant, Hardy","Delosperma cooperi","G","E",2,0.5,6,10,5,9,"D","Summer","#B0306A","#8AA090","Succulent carpet with neon flowers."),
  ("Sedum 'Dragon's Blood'","Sedum spurium 'Dragon's Blood'","G","E",2,0.5,5,10,3,9,"D","Summer","#C03A4A","#7A3A48","Red-flowered mat for dry sites."),
  ("Sedum, Two-Row","Sedum kamtschaticum","G","E",1.5,0.5,5,10,3,9,"D","Summer","#F2C84B","#4E8040","Tough yellow-flowering mat."),
  ("Hens and Chicks","Sempervivum tectorum","G","E",1,0.5,5,10,3,8,"D","Summer","#C890B0","#8AA090","Rosette-forming succulent."),
  ("Blue Fescue","Festuca glauca 'Elijah Blue'","G","E",1,1,6,10,4,8,"D","Spring","#C9D4A0","#7AA0B8","Silver-blue tufts."),
  ("Northern Sea Oats","Chasmanthium latifolium","G","D",3,3,3,8,3,9,"MW","Summer","#B8B26A","#4E8040","Native grass with oat-like seedheads."),
  ("Indian Grass","Sorghastrum nutans","G","D",3,6,6,10,3,9,"MD","Fall","#C98A3A","#6A9AA0","Golden plumes; towering prairie grass."),
  ("Big Bluestem","Andropogon gerardii","G","D",3,6,6,10,3,9,"MD","Late Summer","#B8683A","#6A9AA0","Turkey-foot seedheads and red fall color."),
  ("Lindheimer's Muhly","Muhlenbergia lindheimeri","G","E",3,4,6,10,6,9,"MD","Fall","#C9B4A0","#6A9AA0","Blue-green fountain with silvery plumes."),
  ("Fountain Grass 'Hameln'","Pennisetum alopecuroides 'Hameln'","G","D",2.5,3,6,10,5,9,"MD","Summer","#E8D0B0","#4E8040","Compact fountain grass."),
  ("Maiden Grass 'Morning Light'","Miscanthus sinensis 'Morning Light'","G","D",4,5,6,10,5,9,"MD","Fall","#E8D0B0","#C9D4A0","Variegated clump; choose sterile cultivars."),
  ("River Oats","Chasmanthium latifolium 'River Mist'","G","D",2,2,2,8,3,9,"MW","Summer","#B8B26A","#C9D4A0","Variegated shade-tolerant grass."),
  ("Lyreleaf Sage","Salvia lyrata","G","E",1,0.8,3,10,5,9,"MD","Spring","#8A7AC0","#7A4A5A","Native evergreen rosette that colors in cold weather."),
  ("Red Buckeye","Aesculus pavia","T","D",15,15,3,8,5,9,"M","Spring","#C03A3A","#4E8040","Native small tree with red spring flower spikes for hummingbirds."),
  ("River Birch 'Heritage'","Betula nigra 'Heritage'","T","D",30,40,6,10,3,9,"MW","Spring","#B8B26A","#4E8040","Exfoliating salmon bark and good heat tolerance."),
  ("Sassafras","Sassafras albidum","T","D",25,40,5,10,4,9,"MD","Spring","#C9C14A","#4E8040","Mitten-shaped leaves and orange-red fall color."),
  ("Possumhaw Holly","Ilex decidua","S","D",10,12,4,10,5,9,"MW","Spring","#F3EFE6","#4E8040","Native deciduous holly with heavy red berries."),
  ("Rusty Blackhaw Viburnum","Viburnum rufidulum","S","D",12,15,4,10,5,9,"MD","Spring","#F3EFE6","#4E8040","Glossy leaves, white blooms, and blue-black fruit for birds."),
  ("Doublefile Viburnum","Viburnum plicatum f. tomentosum","S","D",10,10,4,10,5,8,"M","Spring","#F3EFE6","#4E8040","Layered white flower tiers and burgundy fall color."),
  ("Koreanspice Viburnum","Viburnum carlesii","S","D",6,6,4,10,4,7,"M","Spring","#F3C8D4","#4E8040","Highly fragrant pink-white spring blooms."),
  ("Oregon Grape Holly, Compact","Mahonia aquifolium 'Compacta'","S","E",3,3,2,6,5,8,"M","Spring","#F2D84B","#2E5A38","Compact evergreen with yellow spring flowers."),
  ("Blue Holly","Ilex x meserveae 'Blue Princess'","S","E",8,10,4,10,4,7,"M","Spring","#F3EFE6","#2E5A38","Glossy blue-green holly with red berries."),
  ("Sweet Pepperbush 'Ruby Spice'","Clethra alnifolia 'Ruby Spice'","S","D",5,6,3,10,3,9,"MW","Summer","#C85A8E","#4E8040","Fragrant rosy flowers for shade and wet sites."),
  ("Hellebore, Stinking","Helleborus foetidus","P","E",2,2,2,5,5,9,"DM","Late Winter","#B4C86A","#2E5A38","Evergreen winter bloomer for dry shade."),
  ("Hardy Cyclamen","Cyclamen hederifolium","P","D",0.5,0.5,1,4,5,9,"D","Fall","#E8A0B4","#4E8040","Tiny fall-blooming corms with marbled foliage."),
  ("Hardy Plumbago","Ceratostigma willmottianum","P","D",3,2,5,10,6,9,"MD","Summer","#4E68C8","#4E8040","Vivid blue summer-to-fall flowers."),
  ("Purple Love Grass","Eragrostis spectabilis","G","D",2,2,6,10,5,9,"DM","Late Summer","#B04A8A","#4E8040","Pink-purple haze of seedheads."),
  ("Tufted Hairgrass","Deschampsia cespitosa","G","D",2,3,3,8,4,9,"MW","Summer","#C9C9A0","#4E8040","Fine-textured airy native grass.")
]

SLUG_RE = re.compile(r"[^a-z0-9]+")
KIND = {"T": "Tree", "S": "Shrub", "P": "Perennial", "G": "Groundcover"}
MOIST = {"D": "'Dry'", "M": "'Medium'", "W": "'Wet'"}
YEAR1 = {"T": 0.25, "S": 0.35, "P": 0.6, "G": 0.5}

existing_ids = set(re.findall(r"id: '([^']+)'", EXISTING))
existing_codes = set(re.findall(r"code: '([A-Z]{3})'", EXISTING))
existing_botanical = set(re.findall(r"botanicalName: '([^']+)'", EXISTING))


def slug(s):
    return SLUG_RE.sub("-", s.lower().replace("'", "")).strip("-")


def make_code(name, used):
    letters = re.sub(r"[^A-Za-z]", "", name).upper()
    cands = [letters[:3]]
    cons = re.sub(r"[AEIOU]", "", letters)
    cands.append((letters[0] + cons[1:3])[:3] if len(cons) >= 3 else letters[:3])
    for i in range(1, len(letters) - 1):
        for j in range(i + 1, len(letters)):
            cands.append(letters[0] + letters[i] + letters[j])
    for c in cands:
        if len(c) == 3 and c not in used:
            return c
    raise RuntimeError(name)


def num(v):
    return str(int(v)) if float(v).is_integer() else str(v)


def main():
    used_codes = set(existing_codes)
    used_ids = set(existing_ids)
    seen_botanical = set(existing_botanical)
    out = []
    counts = {}
    for r in ROWS:
        (common, bot, st, fol, w, h, smin, smax, zmin, zmax, moist, bloom, bhex, fhex, note) = r
        if not zmin <= 7 <= zmax:
            print('BAD ZONE:', common, zmin, zmax, file=sys.stderr)
            continue
        assert smin <= smax <= 12
        sid = slug(common)
        if sid in used_ids or bot in seen_botanical:
            print("SKIP duplicate:", common, file=sys.stderr)
            continue
        used_ids.add(sid)
        seen_botanical.add(bot)
        code = make_code(common, used_codes)
        used_codes.add(code)
        y1 = max(0.3, round(w * YEAR1[st] * 2) / 2)
        y1 = min(y1, w)
        counts[st] = counts.get(st, 0) + 1
        esc = lambda s: s.replace("\\", "\\\\").replace("'", "\\'")
        out.append(
            "  {\n"
            f"    id: '{sid}',\n    code: '{code}',\n"
            f"    commonName: '{esc(common)}',\n    botanicalName: '{esc(bot)}',\n"
            f"    stratum: '{KIND[st]}',\n    foliage: '{'Evergreen' if fol == 'E' else 'Deciduous'}',\n"
            f"    matureWidthFt: {num(w)},\n    yearOneWidthFt: {num(y1)},\n    matureHeightFt: {num(h)},\n"
            f"    sunMinHours: {num(smin)},\n    sunMaxHours: {num(smax)},\n"
            f"    zoneMin: {zmin},\n    zoneMax: {zmax},\n"
            f"    moisture: [{', '.join(MOIST[m] for m in moist)}],\n"
            f"    bloomSeason: '{esc(bloom)}',\n    bloomColor: '{bhex}',\n    foliageColor: '{fhex}',\n"
            f"    notes: '{esc(note)}',\n"
            "  },"
        )
    header = (
        "import type { PlantSpecies } from '../types/domain';\n\n"
        "/**\n * Zone 7-hardy additions to the starter catalog (non-invasive; ~60% eastern North American natives).\n"
        " * GENERATED by scripts/gen-zone7-catalog.py: edit the script rows, not this file.\n */\n"
        "export const ZONE_7_STARTER_SPECIES: readonly PlantSpecies[] = [\n"
    )
    OUT.write_text(header + "\n".join(out) + "\n];\n")
    print(len(out), counts)


main()
