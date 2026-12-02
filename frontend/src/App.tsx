
import { useEffect, useState } from "react";
import { ref, onValue } from "firebase/database";
import { bancoDados } from "./configuracoes/firebase";

function App() {
    const [conectado, definirConectado] = useState(false);

    useEffect(() => {
        const referencia = ref(bancoDados, ".info/connected");

        return onValue(referencia, (resultado) => {
            definirConectado(resultado.val() === true);
        });
    }, []);

    return (
        <main>
            <h1>AmostraTec SENAI</h1>
            <h2>Sistema de votação</h2>

            <p>
                Firebase: {conectado
                    ? "Conectado"
                    : "Desconectado"}
            </p>
        </main>
    );
}

export default App;
