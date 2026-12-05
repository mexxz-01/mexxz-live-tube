package com.mexxz.pulsesub;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Shader;
import android.util.AttributeSet;
import android.view.View;

import java.util.ArrayList;
import java.util.List;

public class TrajectoryChartView extends View {
    private final Paint gridPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint labelPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint linePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint glowPaint = new Paint(Paint.ANTI_ALIAS_FLAG);

    private List<Metrics.Point> points = new ArrayList<>();

    public TrajectoryChartView(Context context) {
        super(context);
        init();
    }

    public TrajectoryChartView(Context context, AttributeSet attrs) {
        super(context, attrs);
        init();
    }

    private void init() {
        gridPaint.setColor(Color.parseColor("#14FFFFFF"));
        gridPaint.setStrokeWidth(2f);

        labelPaint.setColor(Color.parseColor("#94A3B8"));
        labelPaint.setTextSize(26f);
        labelPaint.setTextAlign(Paint.Align.RIGHT);

        linePaint.setColor(Color.parseColor("#FF0033"));
        linePaint.setStrokeWidth(5f);
        linePaint.setStyle(Paint.Style.STROKE);
        linePaint.setStrokeCap(Paint.Cap.ROUND);
        linePaint.setStrokeJoin(Paint.Join.ROUND);

        dotPaint.setColor(Color.parseColor("#FF0033"));
        glowPaint.setColor(Color.parseColor("#44FF0033"));
    }

    public void setPoints(List<Metrics.Point> nextPoints) {
        this.points = nextPoints != null ? new ArrayList<>(nextPoints) : new ArrayList<>();
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float w = getWidth();
        float h = getHeight();
        if (w <= 0 || h <= 0) return;

        float padLeft = 120f;
        float padRight = 24f;
        float padTop = 20f;
        float padBottom = 26f;
        float plotW = Math.max(20f, w - padLeft - padRight);
        float plotH = Math.max(20f, h - padTop - padBottom);

        if (points.size() < 2) {
            labelPaint.setTextAlign(Paint.Align.CENTER);
            canvas.drawText("Collecting live snapshots...", w / 2f, h / 2f, labelPaint);
            labelPaint.setTextAlign(Paint.Align.RIGHT);
            return;
        }

        long min = Long.MAX_VALUE;
        long max = Long.MIN_VALUE;
        for (Metrics.Point p : points) {
            if (p.count < min) min = p.count;
            if (p.count > max) max = p.count;
        }
        if (min == max) {
            min = Math.max(0L, min - 5L);
            max += 5L;
        } else {
            long span = max - min;
            min = Math.max(0L, min - Math.max(1L, span / 6L));
            max += Math.max(1L, span / 6L);
        }
        long range = Math.max(1L, max - min);

        for (int i = 0; i <= 3; i++) {
            float ratio = i / 3f;
            float y = padTop + plotH - ratio * plotH;
            canvas.drawLine(padLeft, y, padLeft + plotW, y, gridPaint);
            long val = min + Math.round(ratio * range);
            canvas.drawText(Metrics.formatCompact(val), padLeft - 14f, y + 9f, labelPaint);
        }

        Path linePath = new Path();
        Path fillPath = new Path();
        float lastX = padLeft;
        float lastY = padTop + plotH;

        for (int i = 0; i < points.size(); i++) {
            float x = padLeft + ((float) i / (points.size() - 1)) * plotW;
            float y = padTop + plotH - ((float) (points.get(i).count - min) / range) * plotH;
            if (i == 0) {
                linePath.moveTo(x, y);
                fillPath.moveTo(x, padTop + plotH);
                fillPath.lineTo(x, y);
            } else {
                linePath.lineTo(x, y);
                fillPath.lineTo(x, y);
            }
            lastX = x;
            lastY = y;
        }

        fillPath.lineTo(lastX, padTop + plotH);
        fillPath.close();

        fillPaint.setShader(new LinearGradient(
                0f, padTop, 0f, padTop + plotH,
                Color.parseColor("#55FF0033"),
                Color.parseColor("#02FF0033"),
                Shader.TileMode.CLAMP
        ));
        canvas.drawPath(fillPath, fillPaint);
        canvas.drawPath(linePath, linePaint);

        canvas.drawCircle(lastX, lastY, 16f, glowPaint);
        canvas.drawCircle(lastX, lastY, 8f, dotPaint);
    }
}
