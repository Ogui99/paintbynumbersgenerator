import { Random } from "../random";

export class Vector {

    public tag:any;
    
    constructor(public values: number[], public weight: number = 1) { }

    public distanceTo(p: Vector): number {
        let sumSquares = 0;
        for (let i: number = 0; i < this.values.length; i++) {
            sumSquares += (p.values[i] - this.values[i]) * (p.values[i] - this.values[i]);
        }

        return Math.sqrt(sumSquares);
    }

    /**
     *  Calculates the weighted average of the given points
     */
    public static average(pts: Vector[]): Vector {
        if (pts.length === 0) {
            throw Error("Can't average 0 elements");
        }

        const dims = pts[0].values.length;
        const values = [];
        for (let i: number = 0; i < dims; i++) {
            values.push(0);
        }

        let weightSum = 0;
        for (const p of pts) {
            weightSum += p.weight;

            for (let i: number = 0; i < dims; i++) {
                values[i] += p.weight * p.values[i];
            }
        }

        for (let i: number = 0; i < values.length; i++) {
            values[i] /= weightSum;
        }

        return new Vector(values);
    }
}

export class KMeans {

    public currentIteration: number = 0;
    public pointsPerCategory: Vector[][] = [];

    public centroids: Vector[] = [];
    public currentDeltaDistanceDifference: number = 0;

    constructor(private points: Vector[], public k: number, private random:Random, centroids: Vector[] | null = null) {

        if (centroids != null) {
            this.centroids = centroids;
            for (let i: number = 0; i < this.k; i++) {
                this.pointsPerCategory.push([]);
            }
        } else {
            this.initCentroids();
        }
    }

    /**
     * k-means++ initialisation: each new starting centroid is picked with a probability
     * proportional to (pixel weight × squared distance to the nearest centroid so far).
     * Starting colours are therefore spread across the image's colours, so small but very
     * different colours (black pupils, a bright eye) are not swallowed by the dominant ones.
     * Uses the seeded generator, so a fixed seed gives a repeatable result.
     */
    private initCentroids() {
        const n = this.points.length;
        const pickWeighted = (scores: Float64Array, total: number) => {
            let r = this.random.next() * total;
            for (let i = 0; i < n; i++) {
                r -= scores[i];
                if (r <= 0) { return i; }
            }
            return n - 1;
        };
        const nearest = new Float64Array(n).fill(Number.MAX_VALUE);
        const scores = new Float64Array(n);
        let total = 0;
        for (let i = 0; i < n; i++) { scores[i] = this.points[i].weight; total += scores[i]; }
        let chosen = pickWeighted(scores, total);
        for (let c: number = 0; c < this.k; c++) {
            const centroid = this.points[chosen];
            this.centroids.push(new Vector(centroid.values.slice(), centroid.weight));
            this.pointsPerCategory.push([]);
            if (c === this.k - 1) { break; }
            total = 0;
            for (let i = 0; i < n; i++) {
                const d = this.points[i].distanceTo(centroid);
                if (d * d < nearest[i]) { nearest[i] = d * d; }
                scores[i] = this.points[i].weight * nearest[i];
                total += scores[i];
            }
            chosen = total > 0 ? pickWeighted(scores, total) : Math.floor(n * this.random.next());
        }
    }

    public step() {
        // clear category
        for (let i: number = 0; i < this.k; i++) {
            this.pointsPerCategory[i] = [];
        }

        // calculate points per centroid
        for (const p of this.points) {
            let minDist = Number.MAX_VALUE;
            let centroidIndex: number = -1;
            for (let k: number = 0; k < this.k; k++) {
                const dist = this.centroids[k].distanceTo(p);
                if (dist < minDist) {
                    centroidIndex = k;
                    minDist = dist;

                }
            }
            this.pointsPerCategory[centroidIndex].push(p);
        }

        let totalDistanceDiff = 0;

        // adjust centroids
        for (let k: number = 0; k < this.pointsPerCategory.length; k++) {
            const cat = this.pointsPerCategory[k];
            if (cat.length > 0) {
                const avg = Vector.average(cat);

                const dist = this.centroids[k].distanceTo(avg);
                totalDistanceDiff += dist;
                this.centroids[k] = avg;
            }
        }
        this.currentDeltaDistanceDifference = totalDistanceDiff;

        this.currentIteration++;
    }
}
