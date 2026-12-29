import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.imageio.ImageIO;

class AndroidIcon {
    public static void main(String[] args) throws Exception {
        // Use the current branded artwork shared with the web app.
        var image = ImageIO.read(Path.of("icon-512.png").toFile());
        var badge = image.createGraphics();
        try {
            int w = image.getWidth(), h = image.getHeight();
            badge.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            badge.setColor(new Color(0xB91C1C));
            badge.fillRoundRect(w/5, h*72/100, w*3/5, h*23/100, w/16, w/16);
            badge.setFont(new Font("SansSerif", Font.BOLD, w/7));
            badge.setColor(Color.WHITE);
            var fm=badge.getFontMetrics();
            badge.drawString("DEV", (w-fm.stringWidth("DEV"))/2, h*72/100+(h*23/100-fm.getHeight())/2+fm.getAscent());
        } finally { badge.dispose(); }
        var resources = Path.of("android/app/src/main/res");
        String[] densities = {"mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"};
        int[] sizes = {48, 72, 96, 144, 192};
        for (int i = 0; i < densities.length; i++) {
            var folder = resources.resolve("mipmap-" + densities[i]);
            writeIcon(image, folder.resolve("ic_launcher.png"), sizes[i], sizes[i]);
            writeIcon(image, folder.resolve("ic_launcher_round.png"), sizes[i], sizes[i]);
            int layer = sizes[i] * 9 / 4;
            // Leave room for Android's adaptive mask around the supplied square artwork.
            writeIcon(image, folder.resolve("ic_launcher_foreground.png"), layer, layer * 5 / 6);
        }
        var adaptive = resources.resolve("mipmap-anydpi-v26");
        Files.createDirectories(adaptive);
        var background = String.format("#%06X", image.getRGB(0, 0) & 0xffffff);
        var xml = """
            <?xml version="1.0" encoding="utf-8"?>
            <adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
                <background android:drawable="@color/gym_log_launcher_background" />
                <foreground android:drawable="@mipmap/ic_launcher_foreground" />
            </adaptive-icon>
            """;
        Files.writeString(adaptive.resolve("ic_launcher.xml"), xml);
        Files.writeString(adaptive.resolve("ic_launcher_round.xml"), xml);
        var values = resources.resolve("values");
        Files.createDirectories(values);
        Files.writeString(values.resolve("gym_log_launcher_colors.xml"),
            "<resources><color name=\"gym_log_launcher_background\">" + background + "</color></resources>\n");
    }

    private static void writeIcon(BufferedImage source, Path path, int size, int artwork) throws Exception {
        Files.createDirectories(path.getParent());
        var output = new BufferedImage(size, size, BufferedImage.TYPE_INT_RGB);
        Graphics2D canvas = output.createGraphics();
        try {
            canvas.setColor(new Color(source.getRGB(0, 0)));
            canvas.fillRect(0, 0, size, size);
            canvas.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            int inset = (size - artwork) / 2;
            canvas.drawImage(source, inset, inset, artwork, artwork, null);
        } finally {
            canvas.dispose();
        }
        ImageIO.write(output, "png", path.toFile());
    }
}
