#!/usr/bin/env python3
"""Generates src/data/horticulturalIndex.json from compact horticultural rows.

Each row:
  (commonName, botanicalName, stratum, foliage, widthFt, heightFt,
   sunMin, sunMax, zoneMin, zoneMax, moisture, bloomSeason,
   bloomHex, foliageHex, note, aliases)

Stratum: T=Tree, S=Shrub, P=Perennial, G=Groundcover
Foliage: E=Evergreen, D=Deciduous
Moisture: string of D (Dry), M (Medium), W (Wet)

Run: python3 scripts/gen-horticultural-index.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src/data/horticulturalIndex.json"

# Compact rows covering common North American & garden flowers, perennials,
# bulbs, ornamental grasses, groundcovers, shrubs, vines, and trees + cultivars.
ROWS = [
  # ---------------- POPULAR FLOWERS & PERENNIALS ----------------
  ("Limelight Hydrangea", "Hydrangea paniculata 'Limelight'", "S", "D", 7.0, 7.0, 4, 8, 3, 8, "M", "Summer–Fall", "#DCE8C8", "#4E8040", "Vigorous panicle hydrangea with large chartreuse-to-cream flower cones.", ["hydrangea limelight", "panicle hydrangea limelight"]),
  ("Little Lime Hydrangea", "Hydrangea paniculata 'Jane'", "S", "D", 4.0, 4.0, 4, 8, 3, 8, "M", "Summer–Fall", "#DCE8C8", "#4E8040", "Dwarf panicle hydrangea with lime-green summer blooms aging pink.", ["hydrangea little lime"]),
  ("Bobo Hydrangea", "Hydrangea paniculata 'ILVOBO'", "S", "D", 3.5, 3.0, 4, 8, 3, 8, "M", "Summer", "#F4F1EA", "#4E8040", "Compact dwarf panicle hydrangea covered in white flower cones.", ["hydrangea bobo"]),
  ("Endless Summer Hydrangea", "Hydrangea macrophylla 'Bailmer'", "S", "D", 4.0, 4.0, 3, 6, 4, 9, "MW", "Summer", "#6B8FD4", "#4E8040", "Reblooming bigleaf hydrangea; blue in acidic soil, pink in alkaline.", ["hydrangea endless summer", "bigleaf hydrangea"]),
  ("Annabelle Hydrangea", "Hydrangea arborescens 'Annabelle'", "S", "D", 4.5, 4.0, 3, 6, 3, 9, "M", "Summer", "#F4F1EA", "#4E8040", "Smooth hydrangea with huge, snowball-like white summer blooms.", ["hydrangea annabelle", "smooth hydrangea"]),
  ("Incrediball Hydrangea", "Hydrangea arborescens 'Abetwo'", "S", "D", 4.5, 4.5, 3, 7, 3, 8, "M", "Summer", "#F4F1EA", "#4E8040", "Sturdy-stemmed smooth hydrangea with massive white flower heads.", ["hydrangea incrediball"]),
  ("Pinky Winky Hydrangea", "Hydrangea paniculata 'DVPpinky'", "S", "D", 7.0, 7.0, 4, 8, 3, 8, "M", "Summer–Fall", "#E07A98", "#4E8040", "Two-toned panicle hydrangea with white tips and pink bases.", ["hydrangea pinky winky"]),
  ("Double Knock Out Rose", "Rosa 'Radtko'", "S", "D", 3.5, 3.5, 6, 10, 5, 9, "M", "Spring–Fall", "#C93B52", "#3F7A3E", "Disease-resistant shrub rose with continuous cherry-red double blooms.", ["knock out rose", "red knock out rose"]),
  ("Coral Drift Rose", "Rosa 'Meidrifora'", "S", "D", 2.5, 1.5, 6, 10, 4, 11, "M", "Spring–Fall", "#E06D58", "#3F7A3E", "Low mounding groundcover-style shrub rose with coral-orange blooms.", ["drift rose", "pink drift rose", "red drift rose"]),
  ("David Austin Rose", "Rosa 'Ausmas'", "S", "D", 4.0, 4.0, 6, 10, 5, 9, "M", "Summer–Fall", "#E8C060", "#3F7A3E", "English shrub rose with fragrant, cupped old-fashioned blooms.", ["english rose", "austin rose"]),
  ("Stella de Oro Daylily", "Hemerocallis 'Stella de Oro'", "P", "D", 1.5, 1.2, 6, 10, 3, 9, "DM", "Summer", "#E8B838", "#4E8040", "Compact reblooming daylily with golden-yellow trumpet flowers.", ["daylily", "stella d'oro daylily", "stella d oro"]),
  ("Happy Returns Daylily", "Hemerocallis 'Happy Returns'", "P", "D", 1.8, 1.5, 6, 10, 3, 9, "DM", "Summer", "#F2D850", "#4E8040", "Reblooming lemon-yellow daylily for sunny borders.", []),
  ("Black-Eyed Susan 'Goldsturm'", "Rudbeckia fulgida 'Goldsturm'", "P", "D", 2.0, 2.5, 6, 10, 3, 9, "DM", "Summer–Fall", "#E8B838", "#4E8040", "Classic gold-petaled perennial with dark cone centers; pollinator magnet.", ["rudbeckia", "black eyed susan", "goldsturm"]),
  ("Purple Coneflower", "Echinacea purpurea", "P", "D", 2.0, 3.0, 6, 10, 3, 9, "DM", "Summer", "#C86A9A", "#4E8040", "Tough native perennial with daisy-like purple blooms and seed heads.", ["echinacea", "coneflower"]),
  ("Cheyenne Spirit Coneflower", "Echinacea 'Cheyenne Spirit'", "P", "D", 1.8, 2.2, 6, 10, 4, 9, "DM", "Summer", "#D95F43", "#4E8040", "Compact coneflower in vibrant shades of red, orange, and gold.", []),
  ("May Night Salvia", "Salvia x sylvestris 'May Night'", "P", "D", 1.8, 1.8, 6, 10, 4, 8, "DM", "Late Spring–Summer", "#4E42A8", "#4E8040", "Deep violet-blue flower spikes; shear after bloom for repeat flowers.", ["salvia", "meadow sage", "caradonna salvia"]),
  ("Walker's Low Catmint", "Nepeta x faassenii 'Walker's Low'", "P", "D", 2.5, 2.0, 6, 10, 3, 8, "DM", "Spring–Fall", "#7B68C8", "#6B8E78", "Aromatic gray-green foliage with clouds of lavender-blue flowers.", ["catmint", "nepeta", "walkers low"]),
  ("Autumn Joy Sedum", "Hylotelephium 'Herbstfreude'", "P", "D", 2.0, 2.0, 6, 10, 3, 9, "D", "Late Summer–Fall", "#C4637B", "#6A8F6B", "Succulent upright perennial with broccoli-like buds turning coppery pink.", ["stonecrop", "sedum", "autumn joy"]),
  ("Sarah Bernhardt Peony", "Paeonia lactiflora 'Sarah Bernhardt'", "P", "D", 3.0, 3.0, 6, 10, 3, 8, "M", "Late Spring", "#E8A0B8", "#4E8040", "Classic fragrant double-pink peony; long-lived heirloom perennial.", ["peony", "garden peony"]),
  ("Coral Charm Peony", "Paeonia 'Coral Charm'", "P", "D", 3.0, 3.0, 6, 10, 3, 8, "M", "Late Spring", "#E07A68", "#4E8040", "Semi-double coral-peach blooms fading to soft cream.", []),
  ("Munstead Lavender", "Lavandula angustifolia 'Munstead'", "P", "E", 1.8, 1.5, 6, 10, 5, 9, "D", "Summer", "#7B68C8", "#6A8F88", "Compact English lavender with fragrant purple spikes.", ["english lavender", "lavender"]),
  ("Hidcote Lavender", "Lavandula angustifolia 'Hidcote'", "P", "E", 1.5, 1.5, 6, 10, 5, 9, "D", "Summer", "#5A44A8", "#6A8F88", "Deep violet-blue English lavender for sunny, well-drained beds.", []),
  ("Phenomenal Lavender", "Lavandula x intermedia 'Niko'", "P", "E", 3.0, 2.5, 6, 10, 5, 9, "D", "Summer", "#7B68C8", "#7A9A92", "Heat- and humidity-tolerant lavandin with long fragrant flower wands.", []),
  ("Shasta Daisy 'Becky'", "Leucanthemum x superbum 'Becky'", "P", "D", 2.5, 3.0, 6, 10, 5, 9, "M", "Summer", "#F4F1EA", "#4E8040", "Sturdy crisp white daisies with yellow centers; great cut flower.", ["shasta daisy", "daisy"]),
  ("Sum and Substance Hosta", "Hosta 'Sum and Substance'", "P", "D", 5.0, 3.0, 1, 4, 3, 9, "M", "Summer", "#D8C8E8", "#8AB84A", "Massive chartreuse-gold shade hosta with thick slug-resistant leaves.", ["hosta"]),
  ("Patriot Hosta", "Hosta 'Patriot'", "P", "D", 2.5, 1.8, 1, 4, 3, 9, "M", "Summer", "#C8B8E0", "#3F7A48", "Dark green leaves with crisp white margins for shade beds.", []),
  ("Halcyon Hosta", "Hosta 'Halcyon'", "P", "D", 2.5, 1.5, 1, 4, 3, 9, "M", "Summer", "#D0C0E0", "#4F7E84", "Thick blue-gray foliage that holds color well in shade.", []),
  ("Palace Purple Heuchera", "Heuchera micrantha 'Palace Purple'", "P", "E", 1.5, 1.2, 2, 6, 4, 9, "M", "Summer", "#F4F1EA", "#5C2A3A", "Deep burgundy-maple leaves for shade and part-shade borders.", ["coral bells", "heuchera", "alumroot"]),
  ("Fanal Astilbe", "Astilbe x arendsii 'Fanal'", "P", "D", 1.8, 2.0, 2, 5, 4, 8, "MW", "Early Summer", "#B83048", "#4E8040", "Feathery crimson flower plumes over ferny foliage for moist shade.", ["astilbe", "false spirea"]),
  ("Russian Sage", "Salvia yangii", "P", "D", 3.5, 3.5, 6, 10, 4, 9, "D", "Late Summer–Fall", "#7B8AD8", "#8AA096", "Airy silver-gray stems with clouds of lavender-blue blooms.", ["perovskia", "russian sage"]),
  ("Moonshine Yarrow", "Achillea 'Moonshine'", "P", "D", 2.0, 2.0, 6, 10, 3, 8, "D", "Summer", "#E8D048", "#7A947E", "Flat-topped canary-yellow flower clusters over ferny gray foliage.", ["yarrow", "achillea"]),
  ("David Phlox", "Phlox paniculata 'David'", "P", "D", 2.5, 3.5, 5, 9, 4, 8, "M", "Summer", "#F4F1EA", "#4E8040", "Mildew-resistant tall garden phlox with fragrant white panicles.", ["garden phlox", "tall phlox"]),
  ("Creeping Phlox 'Emerald Blue'", "Phlox subulata 'Emerald Blue'", "G", "E", 2.0, 0.5, 6, 10, 3, 9, "DM", "Spring", "#9EB4E8", "#4E8040", "Mat-forming spring groundcover smothered in lavender-blue blooms.", ["moss phlox", "creeping phlox"]),
  ("Siberian Iris 'Caesar's Brother'", "Iris sibirica 'Caesar's Brother'", "P", "D", 2.0, 3.0, 5, 10, 3, 9, "MW", "Late Spring", "#3E3898", "#4E8040", "Velvety deep purple-blue flowers above graceful grassy foliage.", ["siberian iris", "iris"]),
  ("Bearded Iris", "Iris germanica", "P", "D", 1.5, 2.5, 6, 10, 3, 9, "DM", "Spring", "#7B5EC8", "#6A8F78", "Showy ruffled spring blooms above sword-like leaves.", ["german iris", "tall bearded iris"]),
  ("Bleeding Heart", "Lamprocapnos spectabilis", "P", "D", 2.5, 2.5, 1, 5, 3, 9, "M", "Spring", "#E06A94", "#5B8F5C", "Arching stems dangling heart-shaped pink-and-white spring blooms.", ["dicentra", "old-fashioned bleeding heart"]),
  ("Lenten Rose", "Helleborus x hybridus", "P", "E", 1.8, 1.5, 1, 5, 4, 9, "M", "Late Winter–Spring", "#C87A9A", "#2E5A38", "Evergreen shade perennial with nodding early-spring blossoms.", ["hellebore", "helleborus"]),
  ("Foxglove", "Digitalis purpurea", "P", "D", 1.5, 4.0, 3, 7, 4, 8, "M", "Early Summer", "#D478A4", "#4E8040", "Tall spires of tubular speckled bells; biennial or short-lived perennial.", ["digitalis"]),
  ("Delphinium", "Delphinium elatum", "P", "D", 2.0, 4.5, 6, 9, 3, 7, "M", "Summer", "#4C74D0", "#4E8040", "Statuesque spikes of vivid blue, violet, or white summer flowers.", ["larkspur"]),
  ("Bigleaf Lupine", "Lupinus polyphyllus", "P", "D", 1.8, 3.0, 5, 9, 4, 8, "M", "Late Spring–Summer", "#5E5AC8", "#4E8040", "Palmate leaves and dense vertical racemes of pea-like blooms.", ["lupine"]),
  ("Tulip", "Tulipa gesneriana", "P", "D", 0.5, 1.5, 6, 10, 3, 8, "DM", "Spring", "#D94452", "#5A8A58", "Classic spring-flowering bulb with cup-shaped blooms in many colors.", ["garden tulip"]),
  ("Daffodil", "Narcissus pseudonarcissus", "P", "D", 0.6, 1.2, 5, 10, 3, 8, "M", "Early Spring", "#F2D43B", "#5A8A58", "Deer-resistant spring bulb with cheerful yellow trumpet flowers.", ["narcissus", "jonquil"]),
  ("Dahlia", "Dahlia pinnata", "P", "D", 2.0, 3.5, 6, 10, 8, 11, "M", "Summer–Fall", "#D95278", "#4E8040", "Tuberous summer-to-frost showstopper; lift tubers in cold zones.", ["garden dahlia"]),
  ("Zinnia", "Zinnia elegans", "P", "D", 1.2, 2.5, 6, 10, 9, 11, "DM", "Summer–Fall", "#E05A47", "#4E8040", "Fast, heat-loving annual flower prized by butterflies and for bouquets.", ["common zinnia"]),
  ("French Marigold", "Tagetes patula", "P", "D", 1.0, 1.0, 6, 10, 9, 11, "DM", "Summer–Fall", "#E88B28", "#4E8040", "Compact annual flower with ruffled gold, orange, and mahogany blooms.", ["marigold"]),
  ("Garden Cosmos", "Cosmos bipinnatus", "P", "D", 1.5, 3.5, 6, 10, 9, 11, "D", "Summer–Fall", "#E07AA8", "#5B8F3C", "Feathery foliage and airy pink, white, or magenta daisy blooms.", ["cosmos"]),
  ("Annual Sunflower", "Helianthus annuus", "P", "D", 2.0, 6.0, 6, 10, 9, 11, "DM", "Summer", "#F2C438", "#4E8040", "Bold golden-rayed flower heads following the sun; loved by birds.", ["sunflower"]),
  ("Garden Mum", "Chrysanthemum x morifolium", "P", "D", 2.0, 2.0, 6, 10, 5, 9, "M", "Fall", "#C95238", "#4E8040", "Mounded fall perennial bursting with dense autumn blooms.", ["chrysanthemum", "hardy mum"]),
  ("New England Aster", "Symphyotrichum novae-angliae", "P", "D", 2.5, 4.0, 6, 10, 4, 8, "M", "Fall", "#8E58B8", "#4E8040", "Late-season native perennial covered in purple-pink aster blooms.", ["aster", "purple dome aster"]),
  ("Tickseed 'Moonbeam'", "Coreopsis verticillata 'Moonbeam'", "P", "D", 2.0, 1.8, 6, 10, 3, 9, "D", "Summer", "#F2E06B", "#5B8F3C", "Threadleaf perennial with airy pale-yellow star flowers all summer.", ["coreopsis", "threadleaf coreopsis"]),
  ("Bee Balm", "Monarda didyma", "P", "D", 2.5, 3.5, 4, 9, 4, 9, "MW", "Summer", "#C93B48", "#4E8040", "Aromatic native with shaggy scarlet flowers; hummingbird favorite.", ["monarda", "bergamot"]),
  ("Cardinal Flower", "Lobelia cardinalis", "P", "D", 1.5, 3.0, 3, 8, 3, 9, "MW", "Summer–Fall", "#D02E38", "#4E8040", "Electric-red spikes for moist borders and rain gardens.", ["lobelia"]),
  ("Joe Pye Weed 'Little Joe'", "Eutrochium dubium 'Little Joe'", "P", "D", 3.0, 4.0, 5, 10, 3, 9, "MW", "Late Summer", "#C4789C", "#4E8040", "Compact native with dusty-rose flower domes that attract butterflies.", ["joe pye weed"]),
  ("Anise Hyssop 'Blue Fortune'", "Agastache 'Blue Fortune'", "P", "D", 2.0, 3.0, 6, 10, 5, 9, "DM", "Summer–Fall", "#6E7CD0", "#4E8040", "Licorice-scented foliage and long-blooming periwinkle flower spikes.", ["agastache", "hyssop"]),
  ("Hardy Hibiscus 'Luna'", "Hibiscus moscheutos 'Luna'", "P", "D", 3.0, 3.0, 6, 10, 5, 9, "MW", "Summer", "#D45278", "#4E8040", "Dinner-plate sized tropical-looking blooms on a compact cold-hardy perennial.", ["rose mallow", "hardy hibiscus"]),
  ("Allium 'Globemaster'", "Allium 'Globemaster'", "P", "D", 1.5, 3.0, 6, 10, 4, 8, "DM", "Late Spring", "#8A5CC8", "#5A8A58", "Architectural 8-inch purple flower globes above strap leaves.", ["ornamental onion", "allium"]),
  ("Columbine", "Aquilegia canadensis", "P", "D", 1.5, 2.0, 2, 7, 3, 8, "DM", "Spring", "#D94A38", "#5B8F5C", "Delicate spurred red-and-yellow bells for woodland edges.", ["aquilegia", "wild columbine"]),
  ("Japanese Anemone", "Eriocapitella hupehensis", "P", "D", 2.5, 3.5, 3, 7, 4, 8, "M", "Late Summer–Fall", "#E8A0B8", "#4E8040", "Graceful tall stems topped with rose-pink or white late-season blooms.", ["anemone", "windflower"]),
  ("Dianthus 'Firewitch'", "Dianthus gratianopolitanus 'Firewitch'", "P", "E", 1.2, 0.6, 6, 10, 3, 9, "D", "Late Spring", "#D84288", "#5B8A88", "Spicy-fragrant magenta pinks over blue-gray evergreen mats.", ["dianthus", "cheddar pinks"]),
  ("Hardy Geranium 'Rozanne'", "Geranium 'Rozanne'", "P", "D", 2.5, 1.5, 4, 9, 5, 8, "M", "Summer–Fall", "#586CD4", "#4E8040", "Sprawling cranesbill blooming nonstop in violet-blue from June to frost.", ["cranesbill", "geranium rozanne"]),
  ("Lantana 'Miss Huff'", "Lantana camara 'Miss Huff'", "S", "D", 4.0, 4.0, 6, 10, 7, 11, "D", "Summer–Fall", "#E87A30", "#4E8040", "Heat-loving shrubby perennial with multi-colored orange-pink clusters.", ["lantana"]),

  # ---------------- ORNAMENTAL GRASSES & GROUNDCOVERS ----------------
  ("Karl Foerster Feather Reed Grass", "Calamagrostis x acutiflora 'Karl Foerster'", "P", "D", 2.5, 5.0, 6, 10, 4, 9, "M", "Summer–Fall", "#D8C7A8", "#4E8040", "Strictly upright ornamental grass with golden wheat-like plumes.", ["karl foerster", "feather reed grass"]),
  ("Pink Muhly Grass", "Muhlenbergia capillaris", "P", "D", 3.0, 3.0, 6, 10, 5, 9, "D", "Fall", "#E07AA8", "#4E8040", "Cloudlike pink-purple airy plumes glowing in autumn sunlight.", ["muhly grass"]),
  ("Little Bluestem 'Standing Ovation'", "Schizachyrium scoparium 'Standing Ovation'", "P", "D", 2.0, 3.5, 6, 10, 3, 8, "D", "Fall", "#C8A078", "#5B808A", "Upright blue-green native grass turning fiery orange-red in fall.", ["little bluestem"]),
  ("Shenandoah Switchgrass", "Panicum virgatum 'Shenandoah'", "P", "D", 2.5, 4.0, 6, 10, 4, 9, "DM", "Late Summer–Fall", "#B84A5A", "#4E8040", "Red-tipped native grass with airy seed panicles.", ["switchgrass"]),
  ("Hameln Fountain Grass", "Cenchrus alopecuroides 'Hameln'", "P", "D", 2.5, 2.5, 6, 10, 5, 9, "DM", "Late Summer–Fall", "#E8DFC8", "#4E8040", "Compact arching grass with soft buff bottlebrush plumes.", ["fountain grass"]),
  ("Creeping Thyme", "Thymus praecox", "G", "E", 1.5, 0.2, 6, 10, 4, 9, "D", "Summer", "#C86A9A", "#4E7A48", "Fragrant, walkable low mat for stepping stones and sunny slopes.", ["mother of thyme", "elfin thyme"]),
  ("Bugleweed 'Chocolate Chip'", "Ajuga reptans 'Chocolate Chip'", "G", "E", 1.5, 0.4, 2, 7, 4, 9, "M", "Spring", "#4C5EC8", "#4E3838", "Dense chocolate-burgundy groundcover with blue spring spikes.", ["ajuga"]),
  ("Japanese Spurge", "Pachysandra terminalis", "G", "E", 1.5, 0.8, 0, 4, 4, 8, "M", "Spring", "#F4F1EA", "#3A6A38", "Classic evergreen groundcover for dry or deep shade under trees.", ["pachysandra"]),
  ("Periwinkle", "Vinca minor", "G", "E", 2.0, 0.5, 1, 6, 4, 9, "M", "Spring", "#6B78D8", "#2E5A38", "Trailing evergreen groundcover with periwinkle-blue flowers.", ["vinca", "creeping myrtle"]),
  ("Liriope 'Big Blue'", "Liriope muscari 'Big Blue'", "G", "E", 1.5, 1.2, 2, 9, 5, 10, "DM", "Late Summer", "#7B5EC8", "#3A6A38", "Tough grass-like border plant with lavender flower spikes.", ["lilyturf", "liriope"]),
  ("Blue Rug Juniper", "Juniperus horizontalis 'Wiltonii'", "G", "E", 6.0, 0.5, 6, 10, 3, 9, "D", "Spring", "#9A8A5B", "#5A8AA0", "Trailing silvery-blue evergreen groundcover for sunny banks.", ["creeping juniper"]),

  # ---------------- POPULAR SHRUBS & VINES ----------------
  ("Emerald Green Arborvitae", "Thuja occidentalis 'Smaragd'", "S", "E", 4.0, 14.0, 5, 10, 2, 7, "M", "Spring", "#9A8A5B", "#2F6A3A", "Narrow, bright-green pyramidal evergreen for privacy hedges.", ["arborvitae", "smaragd arborvitae"]),
  ("Green Giant Arborvitae", "Thuja standishii x plicata 'Green Giant'", "T", "E", 12.0, 45.0, 6, 10, 5, 8, "M", "Spring", "#9A8A5B", "#2F5A3A", "Fast-growing pyramidal evergreen privacy screen.", []),
  ("Wintergreen Boxwood", "Buxus sinica var. insularis 'Wintergreen'", "S", "E", 4.0, 4.0, 3, 8, 4, 9, "M", "Spring", "#C8D4A0", "#3A6A38", "Cold-hardy evergreen boxwood holding rich green color in winter.", ["boxwood", "green velvet boxwood"]),
  ("Sky Pencil Holly", "Ilex crenata 'Sky Pencil'", "S", "E", 2.0, 8.0, 4, 9, 5, 9, "M", "Spring", "#F4F1EA", "#2E5A38", "Ultra-narrow columnar Japanese holly for tight entryways.", ["japanese holly"]),
  ("PJM Rhododendron", "Rhododendron 'PJM'", "S", "E", 4.5, 4.5, 3, 7, 4, 8, "M", "Early Spring", "#C85EA0", "#2E5A38", "Cold-hardy evergreen shrub with lavender-pink spring blooms.", ["rhododendron"]),
  ("Encore Azalea 'Autumn Twist'", "Rhododendron 'Conlep'", "S", "E", 4.0, 4.5, 4, 8, 6, 10, "M", "Spring–Fall", "#D86A9A", "#2E5A38", "Reblooming evergreen azalea with bi-color pink and white flowers.", ["azalea", "encore azalea"]),
  ("Diabolo Ninebark", "Physocarpus opulifolius 'Monlo'", "S", "D", 8.0, 8.0, 5, 10, 2, 7, "DM", "Early Summer", "#F4F1EA", "#4E2030", "Deep purple foliage and pinkish-white button flowers.", ["ninebark", "summer wine ninebark"]),
  ("Goldmound Spirea", "Spiraea japonica 'Goldmound'", "S", "D", 3.5, 2.5, 6, 10, 4, 8, "M", "Summer", "#E88AA8", "#C9C040", "Bright golden-chartreuse foliage mound topped with pink flowers.", ["spirea"]),
  ("Pugster Blue Butterfly Bush", "Buddleia 'SMNBDBT'", "S", "D", 2.5, 2.0, 6, 10, 5, 9, "D", "Summer–Fall", "#6A5EC8", "#6A8F78", "Dwarf butterfly bush with full-sized fragrant true-blue panicles.", ["butterfly bush", "buddleja"]),
  ("Wine & Roses Weigela", "Weigela florida 'Alexandra'", "S", "D", 4.5, 4.5, 6, 10, 4, 8, "M", "Late Spring", "#D8588A", "#4E2030", "Dark burgundy foliage paired with rosy-pink trumpet blooms.", ["weigela"]),
  ("Doublefile Viburnum", "Viburnum plicatum f. tomentosum", "S", "D", 10.0, 9.0, 4, 8, 5, 8, "M", "Late Spring", "#F4F1EA", "#4E8040", "Horizontal tiered branches lined with lacecap white blooms.", ["viburnum"]),
  ("Common Lilac", "Syringa vulgaris", "S", "D", 10.0, 12.0, 6, 10, 3, 7, "M", "Spring", "#9E7AC8", "#4E8040", "Intensely fragrant lavender-purple panicles in mid-spring.", ["lilac"]),
  ("Forsythia 'Lynwood Gold'", "Forsythia x intermedia 'Lynwood'", "S", "D", 7.0, 7.0, 6, 10, 5, 8, "M", "Early Spring", "#F2D43B", "#4E8040", "Explosive golden-yellow wands signaling the start of spring.", ["forsythia"]),
  ("Burning Bush", "Euonymus alatus", "S", "D", 10.0, 10.0, 4, 10, 4, 8, "DM", "Spring", "#C8D4A0", "#4E8040", "Brilliant scarlet fall color; check regional invasive status before planting.", ["winged euonymus"]),
  ("Camellia 'Yuletide'", "Camellia sasanqua 'Yuletide'", "S", "E", 6.0, 8.0, 3, 7, 7, 10, "M", "Fall–Winter", "#D03048", "#2E5A38", "Glossy evergreen shrub with bright red winter blooms and gold stamens.", ["camellia", "sasanqua camellia"]),
  ("Star Jasmine", "Trachelospermum jasminoides", "S", "E", 6.0, 15.0, 4, 9, 8, 11, "M", "Late Spring", "#F4F1EA", "#2E5A38", "Twining evergreen vine with pinwheel white flowers and sweet scent.", ["confederate jasmine"]),

  # ---------------- POPULAR TREES & CULTIVARS ----------------
  ("Red Maple", "Acer rubrum", "T", "D", 35.0, 50.0, 5, 10, 3, 9, "MW", "Early Spring", "#C94444", "#4E8040", "Fast-growing native shade tree with brilliant red autumn foliage.", ["acer rubrum"]),
  ("Red Sunset Maple", "Acer rubrum 'Franksred'", "T", "D", 35.0, 45.0, 5, 10, 4, 8, "MW", "Early Spring", "#C94444", "#4E8040", "Pyramidal red maple cultivar with dependable bright orange-red fall color.", ["red sunset red maple"]),
  ("October Glory Maple", "Acer rubrum 'PNI 0268'", "T", "D", 35.0, 45.0, 5, 10, 4, 9, "MW", "Early Spring", "#C94444", "#4E8040", "Late-coloring red maple holding crimson leaves into November.", []),
  ("Autumn Blaze Maple", "Acer x freemanii 'Jeffersred'", "T", "D", 40.0, 50.0, 6, 10, 3, 8, "M", "Early Spring", "#C94444", "#4E8040", "Fast-growing Freeman maple hybrid combining silver maple vigor and red maple color.", ["freeman maple"]),
  ("Bloodgood Japanese Maple", "Acer palmatum 'Bloodgood'", "T", "D", 18.0, 18.0, 3, 7, 5, 8, "M", "Spring", "#9A3040", "#5C202C", "Iconic small purple-red specimen tree with crimson autumn foliage.", ["japanese maple", "red japanese maple"]),
  ("Crimson Queen Japanese Maple", "Acer palmatum var. dissectum 'Crimson Queen'", "T", "D", 10.0, 8.0, 3, 7, 5, 8, "M", "Spring", "#9A3040", "#5C202C", "Weeping laceleaf Japanese maple holding deep burgundy color all summer.", ["laceleaf japanese maple"]),
  ("Silver Maple", "Acer saccharinum", "T", "D", 45.0, 65.0, 5, 10, 3, 9, "MW", "Early Spring", "#C9C14A", "#5B8F5C", "Very fast-growing large shade tree with silvery leaf undersides.", []),
  ("Flowering Dogwood", "Cornus florida", "T", "D", 22.0, 22.0, 3, 7, 5, 9, "M", "Spring", "#F4F1EA", "#4E8040", "Graceful understory native with four-bract spring blooms and red berries.", ["dogwood", "cherokee princess dogwood"]),
  ("Kousa Dogwood", "Cornus kousa", "T", "D", 20.0, 20.0, 4, 8, 5, 8, "M", "Late Spring", "#F4F1EA", "#4E8040", "Disease-resistant Asian dogwood blooming after leaves emerge.", ["korean dogwood"]),
  ("Eastern Redbud", "Cercis canadensis", "T", "D", 25.0, 25.0, 3, 8, 4, 9, "M", "Early Spring", "#D46A9E", "#4E8040", "Magenta-pink spring blossoms clinging to bare branches; heart-shaped leaves.", ["redbud"]),
  ("Forest Pansy Redbud", "Cercis canadensis 'Forest Pansy'", "T", "D", 25.0, 25.0, 3, 8, 5, 9, "M", "Early Spring", "#D46A9E", "#5C2A3A", "Purple-leaved redbud cultivar with rosy-pink spring flowers.", []),
  ("Southern Magnolia 'Little Gem'", "Magnolia grandiflora 'Little Gem'", "T", "E", 10.0, 22.0, 5, 10, 7, 9, "M", "Summer", "#F4F1EA", "#2E5A38", "Compact evergreen magnolia with fragrant white blooms and bronze-backed leaves.", ["little gem magnolia", "dwarf southern magnolia"]),
  ("Saucer Magnolia", "Magnolia x soulangeana", "T", "D", 22.0, 22.0, 5, 9, 4, 9, "M", "Early Spring", "#E8B0C4", "#4E8040", "Large goblet-shaped pink-and-white blooms before leaf-out.", ["tulip magnolia"]),
  ("Star Magnolia", "Magnolia stellata", "T", "D", 12.0, 15.0, 5, 9, 4, 8, "M", "Early Spring", "#F4F1EA", "#4E8040", "Multi-stemmed small tree covered in fragrant starry white petals.", []),
  ("Jane Magnolia", "Magnolia 'Jane'", "T", "D", 12.0, 15.0, 5, 9, 4, 8, "M", "Spring", "#C85A88", "#4E8040", "Late-blooming Little Girl hybrid with reddish-purple tulip-like flowers.", ["ann magnolia"]),
  ("Yoshino Cherry", "Prunus x yedoensis", "T", "D", 30.0, 35.0, 6, 10, 5, 8, "M", "Early Spring", "#F6DCE4", "#4E8040", "Cloudlike pale-pink to white spring blossoms; classic avenue cherry.", ["cherry blossom", "flowering cherry"]),
  ("Kwanzan Cherry", "Prunus serrulata 'Kanzan'", "T", "D", 25.0, 30.0, 6, 10, 5, 9, "M", "Spring", "#E88AA8", "#4E8040", "Vase-shaped ornamental cherry loaded with double pink pom-pom blooms.", ["kanzan cherry"]),
  ("Weeping Cherry", "Prunus pendula", "T", "D", 18.0, 20.0, 6, 10, 5, 8, "M", "Early Spring", "#F2B8CC", "#4E8040", "Cascading weeping branches draped in soft pink spring flowers.", []),
  ("Bradford Pear", "Pyrus calleryana 'Bradford'", "T", "D", 25.0, 35.0, 6, 10, 5, 9, "DM", "Spring", "#F4F1EA", "#4E8040", "Ornamental callery pear; prone to storm splitting and invasive in many regions.", ["callery pear", "chanticleer pear"]),
  ("Autumn Brilliance Serviceberry", "Amelanchier x grandiflora 'Autumn Brilliance'", "T", "D", 18.0, 22.0, 4, 9, 4, 9, "M", "Early Spring", "#F4F1EA", "#4E8040", "White spring blooms, edible June berries, and fiery orange-red fall color.", ["serviceberry", "juneberry", "shadbush"]),
  ("Natchez Crape Myrtle", "Lagerstroemia 'Natchez'", "T", "D", 20.0, 25.0, 6, 10, 7, 9, "DM", "Summer", "#F4F1EA", "#4E8040", "Cinnamon-peeling bark, white summer panicles, and orange-red fall foliage.", ["crape myrtle", "crepe myrtle"]),
  ("Dynamite Crape Myrtle", "Lagerstroemia indica 'Whit II'", "T", "D", 12.0, 18.0, 6, 10, 7, 9, "DM", "Summer", "#C92E42", "#4E8040", "Compact crape myrtle with crimson-red summer flower clusters.", []),
  ("River Birch", "Betula nigra", "T", "D", 40.0, 50.0, 5, 10, 4, 9, "MW", "Spring", "#A8B26A", "#4E8040", "Multi-stemmed native with cinnamon-tan peeling bark; tolerates wet soil.", ["heritage river birch"]),
  ("Paper Birch", "Betula papyrifera", "T", "D", 35.0, 55.0, 5, 10, 2, 6, "M", "Spring", "#A8B26A", "#4E8040", "Iconic chalk-white peeling bark and golden fall foliage for cool climates.", ["white birch"]),
  ("Weeping Willow", "Salix babylonica", "T", "D", 40.0, 45.0, 6, 10, 4, 9, "MW", "Spring", "#C8D46A", "#6FA04C", "Graceful sweeping branches; aggressive roots best kept far from pipes.", ["willow"]),
  ("Pin Oak", "Quercus palustris", "T", "D", 35.0, 65.0, 6, 10, 4, 8, "MW", "Spring", "#8A9A5B", "#4E8040", "Pyramidal native oak with drooping lower branches and russet fall color.", []),
  ("Southern Live Oak", "Quercus virginiana", "T", "E", 70.0, 50.0, 6, 10, 7, 10, "DM", "Spring", "#8A9A5B", "#2E5A38", "Sprawling evergreen oak with massive horizontal limbs.", ["live oak"]),
  ("Colorado Blue Spruce", "Picea pungens", "T", "E", 18.0, 50.0, 6, 10, 2, 7, "DM", "Spring", "#9A8A5B", "#5A8AA8", "Pyramidal conifer with stiff silvery-blue needles.", ["blue spruce"]),
  ("Norway Spruce", "Picea abies", "T", "E", 25.0, 60.0, 5, 10, 2, 7, "M", "Spring", "#9A8A5B", "#2F5A3A", "Fast-growing evergreen windbreak tree with pendulous branchlets.", []),
  ("Prairifire Crabapple", "Malus 'Prairifire'", "T", "D", 20.0, 20.0, 6, 10, 4, 8, "M", "Spring", "#D44878", "#4E6848", "Disease-resistant flowering crabapple with magenta blooms and red fruit.", ["flowering crabapple", "crabapple"]),
  ("Shademaster Honey Locust", "Gleditsia triacanthos var. inermis 'Shademaster'", "T", "D", 35.0, 45.0, 6, 10, 4, 9, "DM", "Late Spring", "#C9D4A0", "#6FA04C", "Thornless, seedless tree casting dappled filtered shade over lawns.", ["honey locust"]),
  ("Greenspire Littleleaf Linden", "Tilia cordata 'PNI 6025'", "T", "D", 30.0, 45.0, 5, 10, 3, 7, "M", "Early Summer", "#E8E088", "#4E8040", "Pyramidal shade tree with fragrant summer blossoms loved by bees.", ["littleleaf linden", "linden"]),
  ("Chicago Hardy Fig", "Ficus carica 'Chicago Hardy'", "S", "D", 10.0, 12.0, 6, 10, 5, 10, "DM", "Summer", "#9A8A5B", "#4E8040", "Cold-hardy fruiting fig dying back in harsh winters and resprouting.", ["fig tree", "hardy fig"]),
  ("Apple Tree", "Malus domestica", "T", "D", 18.0, 18.0, 6, 10, 4, 8, "M", "Spring", "#F4D8E0", "#4E8040", "Fruiting orchard tree with fragrant white-pink spring blossoms.", ["honeycrisp apple", "gala apple"]),
  ("Peach Tree", "Prunus persica", "T", "D", 15.0, 15.0, 6, 10, 5, 9, "M", "Early Spring", "#E88AA8", "#4E8040", "Showy pink spring blossoms followed by summer stone fruit.", ["elberta peach"]),
]

STRATUM_MAP = {"T": "Tree", "S": "Shrub", "P": "Perennial", "G": "Groundcover"}
FOLIAGE_MAP = {"E": "Evergreen", "D": "Deciduous"}
MOISTURE_MAP = {"D": "Dry", "M": "Medium", "W": "Wet"}


def main() -> None:
  records = []
  seen_names = set()
  for row in ROWS:
    common, botanical, s_code, f_code, w, h, smin, smax, zmin, zmax, m_str, bseason, bhex, fhex, note, aliases = row
    key = common.lower()
    if key in seen_names:
      raise ValueError(f"Duplicate common name in horticultural index: {common}")
    seen_names.add(key)
    records.append({
      "commonName": common,
      "botanicalName": botanical,
      "stratum": STRATUM_MAP[s_code],
      "foliage": FOLIAGE_MAP[f_code],
      "matureWidthFt": w,
      "yearOneWidthFt": round(max(0.4, w * 0.4), 1),
      "matureHeightFt": h,
      "sunMinHours": smin,
      "sunMaxHours": smax,
      "zoneMin": zmin,
      "zoneMax": zmax,
      "moisture": [MOISTURE_MAP[ch] for ch in m_str],
      "bloomSeason": bseason,
      "bloomColor": bhex,
      "foliageColor": fhex,
      "notes": note,
      "aliases": aliases,
    })

  OUT.write_text(json.dumps(records, separators=(",", ":")) + "\n")
  print(f"Wrote {len(records)} entries to {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
  main()
