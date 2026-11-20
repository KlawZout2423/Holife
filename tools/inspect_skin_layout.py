import cv2, os
import numpy as np

SKIN_PATH = r"C:\Users\Eugene\HoLife-rocketbox-spike\mpfb\assets\skins\middleage_african_male\middleage_darkskinned_male_diffuse.png"
SUIT_PATH = r"C:\Users\Eugene\HoLife-rocketbox-spike\mpfb\assets\clothes\male_casualsuit06\male_casualsuit06_diffuse.png"
OUT_DIR = r"C:\Users\Eugene\.gemini\antigravity\brain\9057ccb8-3ed3-4467-a67e-d6c0ca02eafb"

if os.path.exists(SKIN_PATH):
    img = cv2.imread(SKIN_PATH)
    h, w = img.shape[:2]
    print(f"Skin texture loaded: {w}x{h}")
    # In MakeHuman body textures, the face is typically in the top quadrant (Y: 0 to 1024, X: 512 to 1536)
    # Let's save a preview thumbnail of the texture with a grid
    grid = img.copy()
    for y in range(0, h, 256):
        cv2.line(grid, (0, y), (w, y), (0, 255, 0), 1)
        cv2.putText(grid, f"Y={y}", (10, y + 25), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
    for x in range(0, w, 256):
        cv2.line(grid, (x, 0), (x, h), (0, 255, 0), 1)
        cv2.putText(grid, f"X={x}", (x + 10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)

    thumb = cv2.resize(grid, (512, 512))
    cv2.imwrite(os.path.join(OUT_DIR, "skin_grid_thumb.jpg"), thumb)
    print("Saved skin_grid_thumb.jpg")

if os.path.exists(SUIT_PATH):
    suit = cv2.imread(SUIT_PATH)
    sh, sw = suit.shape[:2]
    print(f"Suit texture loaded: {sw}x{sh}")
    suit_thumb = cv2.resize(suit, (512, 512))
    cv2.imwrite(os.path.join(OUT_DIR, "suit_thumb.jpg"), suit_thumb)
    print("Saved suit_thumb.jpg")
