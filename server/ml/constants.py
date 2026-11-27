"""
OliveGuard — disease metadata, treatment schedules, and local recommendation knowledge base.
"""

# ─── Disease metadata ──────────────────────────────────────────────────────────

DISEASE_INFO = {
    "Healthy": {
        "description": "The olive leaf shows no signs of disease or pest damage.",
        "severity": "None",
    },
    "Peacock Spot": {
        "description": "Visual symptoms include small, dark-brown spots on the upper leaf surface, often surrounded by a yellow halo.",
        "severity": "Medium",
    },
    "Aculus olearius": {
        "description": "Tiny mites that cause leaf deformation and silvering of the foliage.",
        "severity": "Medium",
    },
}

# ─── Treatment step templates ──────────────────────────────────────────────────

TREATMENT_SCHEDULES = {
    "Peacock Spot": [
        {"title": "Apply copper fungicide (Bordeaux mixture 1%)", "description": "Spray both leaf surfaces thoroughly in early morning.", "dayOffset": 0},
        {"title": "Sanitation pruning", "description": "Remove and destroy infected fallen leaves. Prune dense canopy areas.", "dayOffset": 3},
        {"title": "Follow-up fungicide spray", "description": "Re-apply copper spray if rain occurred since first application.", "dayOffset": 14},
        {"title": "Inspect and assess", "description": "Check for new spots. If spreading, consult agronomist.", "dayOffset": 21},
    ],
    "Aculus olearius": [
        {"title": "Apply sulfur acaricide (3-5 g/L)", "description": "Apply wettable sulfur early morning or evening to avoid leaf burn.", "dayOffset": 0},
        {"title": "Release predatory mites", "description": "Order and release Typhlodromus pyri from agricultural supplier.", "dayOffset": 5},
        {"title": "Reduce nitrogen fertilization", "description": "Adjust inputs to avoid soft growth that attracts mites.", "dayOffset": 7},
        {"title": "Monitor and re-assess", "description": "Use 10x hand lens on leaf undersides. Re-treat if population persists.", "dayOffset": 14},
    ],
}

# Class index order MUST match tf.keras.utils.image_dataset_from_directory sort order.
# Python sorts folder names with uppercase before lowercase, giving:
#   Index 0: 'Healthy'           → folder 'Healthy'
#   Index 1: 'aculus_olearius'   → folder 'aculus_olearius'
#   Index 2: 'olive_peacock_spot'→ folder 'olive_peacock_spot'
CLASS_NAMES = ["Healthy", "Aculus olearius", "Peacock Spot"]

# ─── Local expert recommendation knowledge base (Gemini fallback) ──────────────

LOCAL_RECOMMENDATIONS = {
    "Healthy": {
        "assessment": "Your olive tree appears healthy with no visible signs of disease or pest damage. Maintaining current care practices is key to continued health.",
        "actions": [
            "Continue regular irrigation schedule — olive trees need deep watering every 2-3 weeks during dry periods",
            "Apply balanced NPK fertilizer (10-10-10) at the start of the growing season",
            "Prune dead or crossing branches to improve air circulation within the canopy",
            "Monitor leaf undersides weekly for early signs of mites or fungal spores",
            "Maintain a clean orchard floor by removing fallen leaves and fruit debris",
        ],
        "timeline": "This month: routine maintenance and monitoring",
        "prevention": "Schedule preventive copper spray applications before the autumn rainy season to protect against fungal diseases.",
    },
    "Peacock Spot": {
        "assessment": "Peacock spot (Spilocaea oleagina) has been detected. This fungal disease causes premature leaf drop and can reduce yield by 20-30% if untreated. Humid conditions accelerate its spread.",
        "actions": [
            "Apply copper-based fungicide (Bordeaux mixture at 1%) immediately — spray to cover both leaf surfaces",
            "Remove and destroy all fallen infected leaves from the orchard floor to reduce inoculum",
            "Prune dense canopy areas to improve air circulation and reduce leaf wetness duration",
            "Avoid overhead irrigation — switch to drip irrigation to keep foliage dry",
            "Apply a second fungicide treatment 14-21 days after the first if rain persists",
        ],
        "timeline": "Immediate: first fungicide application within 48 hours. This week: sanitation pruning. This month: follow-up treatment.",
        "prevention": "Apply preventive copper sprays in early autumn (September-October) before the rainy season begins — this is the most cost-effective control strategy.",
    },
    "Aculus olearius": {
        "assessment": "Olive mite (Aculus olearius) infestation detected. These microscopic eriophyid mites cause silvering and deformation of leaves, potentially reducing photosynthesis and fruit quality.",
        "actions": [
            "Apply sulfur-based acaricide (wettable sulfur at 3-5 g/L) during early morning or evening to avoid leaf burn",
            "Release predatory mites (Typhlodromus pyri) as biological control — available from agricultural suppliers",
            "Reduce nitrogen fertilization which promotes soft growth attractive to mites",
            "Prune heavily infested shoots and remove them from the orchard",
            "Monitor mite populations weekly using a 10x hand lens on leaf undersides",
        ],
        "timeline": "Immediate: acaricide treatment. This week: order and release predatory mites. This month: reduce nitrogen inputs.",
        "prevention": "Maintain predatory mite populations by avoiding broad-spectrum insecticides. Use selective pest control products to preserve beneficial insects.",
    },
}


def generate_local_recommendation(disease_name: str, confidence: float, severity: str, weather_info: str = "") -> str:
    """Generate a recommendation using local knowledge base."""
    info = LOCAL_RECOMMENDATIONS.get(disease_name, LOCAL_RECOMMENDATIONS["Healthy"])

    result = f"**Assessment**\n{info['assessment']}\n"

    if weather_info:
        result += f"\n**Current Conditions**\n{weather_info}\n"

    result += f"\nConfidence: {confidence * 100:.1f}% | Severity: {severity}\n"
    result += "\n**Recommended Actions**\n"
    for i, action in enumerate(info["actions"], 1):
        result += f"{i}. {action}\n"

    result += f"\n**When to Act:** {info['timeline']}\n"
    result += f"\n**Prevention Tip:** {info['prevention']}"

    return result
