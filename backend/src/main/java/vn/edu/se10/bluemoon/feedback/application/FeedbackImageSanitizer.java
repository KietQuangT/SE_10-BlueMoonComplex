package vn.edu.se10.bluemoon.feedback.application;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import vn.edu.se10.bluemoon.common.error.BadRequestException;

@Component
public class FeedbackImageSanitizer {
    public static final int MAX_BYTES = 5_242_880;
    public record Image(String contentType, byte[] content) { }

    // ponytail: one image at a time; use a bounded decoder pool if throughput requires it.
    public synchronized Image sanitize(MultipartFile file) {
        if (file.getSize() > MAX_BYTES) throw new BadRequestException("FEEDBACK_IMAGE_TOO_LARGE");
        if (file.isEmpty()) throw new BadRequestException("FEEDBACK_IMAGE_INVALID");
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(file.getBytes()))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw new BadRequestException("FEEDBACK_IMAGE_INVALID");
            var reader = readers.next();
            try {
                String format = reader.getFormatName().toLowerCase(java.util.Locale.ROOT);
                if (!format.equals("jpeg") && !format.equals("png")) throw new BadRequestException("FEEDBACK_IMAGE_INVALID");
                reader.setInput(input, true, true);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                if ((long) width * height > 20_000_000L) throw new BadRequestException("FEEDBACK_IMAGE_TOO_LARGE");
                var raw = reader.getRawImageType(0);
                if (raw != null && raw.getColorModel().getColorSpace().getType() == java.awt.color.ColorSpace.TYPE_CMYK)
                    throw new BadRequestException("FEEDBACK_IMAGE_INVALID");
                BufferedImage image = reader.read(0);
                if (image == null) throw new BadRequestException("FEEDBACK_IMAGE_INVALID");
                var writers = ImageIO.getImageWritersByFormatName(format);
                if (!writers.hasNext()) throw new BadRequestException("FEEDBACK_IMAGE_INVALID");
                var writer = writers.next();
                try (var bytes = new ByteArrayOutputStream(); var output = new MemoryCacheImageOutputStream(bytes)) {
                    writer.setOutput(output);
                    var params = writer.getDefaultWriteParam();
                    if (format.equals("jpeg")) {
                        params.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                        params.setCompressionQuality(0.9f);
                    }
                    writer.write(null, new javax.imageio.IIOImage(image, null, null), params);
                    output.flush();
                    if (bytes.size() > MAX_BYTES) throw new BadRequestException("FEEDBACK_IMAGE_TOO_LARGE");
                    return new Image("image/" + format, bytes.toByteArray());
                } finally { writer.dispose(); }
            } finally { reader.dispose(); }
        } catch (BadRequestException ex) { throw ex; }
          catch (Exception ex) { throw new BadRequestException("FEEDBACK_IMAGE_INVALID"); }
    }
}
